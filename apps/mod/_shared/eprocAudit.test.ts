import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Knex } from 'knex';
import { toAuditJson, writeAudit } from './eprocAudit.js';

const TENANT_UUID = '11111111-1111-4111-8111-111111111111';
const ENTITY_UUID = '22222222-2222-4222-8222-222222222222';

describe('writeAudit', () => {
    it('insert baris audit_log dengan kolom Task 1', async () => {
        let inserted: Record<string, unknown> | undefined;

        const knex = ((table: string) => {
            assert.equal(table, 'audit_log');
            return {
                insert(row: Record<string, unknown>) {
                    inserted = row;
                    return Promise.resolve([row]);
                },
            };
        }) as unknown as Knex;

        await writeAudit(knex, {
            tenantId: TENANT_UUID,
            entity: 'usulan',
            id: ENTITY_UUID,
            action: 'update',
            before: { status: 'draft' },
            after: { status: 'dikirim' },
            userId: 'user-audit-1',
        });

        assert.equal(inserted?.instansi_id, TENANT_UUID);
        assert.equal(inserted?.audit_log_tipe_entitas, 'usulan');
        assert.equal(inserted?.audit_log_id_entitas, ENTITY_UUID);
        assert.equal(inserted?.audit_log_aksi, 'update');
        assert.equal(inserted?.audit_log_aktor_user_id, 'user-audit-1');
        assert.deepEqual(inserted?.audit_log_sebelum, { status: 'draft' });
        assert.deepEqual(inserted?.audit_log_sesudah, { status: 'dikirim' });
    });

    it('propagasi error insert ke pemanggil', async () => {
        const knex = ((table: string) => {
            assert.equal(table, 'audit_log');
            return {
                insert() {
                    return Promise.reject(new Error('insert gagal'));
                },
            };
        }) as unknown as Knex;

        await assert.rejects(
            () =>
                writeAudit(knex, {
                    tenantId: TENANT_UUID,
                    entity: 'usulan',
                    id: ENTITY_UUID,
                    action: 'insert',
                    userId: 'user-audit-1',
                }),
            /insert gagal/,
        );
    });
});

describe('toAuditJson', () => {
    it('membuang objek Knex (mis. knex.fn.now()) yang melingkar', () => {
        const raw: Record<string, unknown> = { sql: 'CURRENT_TIMESTAMP', toSQL: () => ({}) };
        raw.client = { timer: raw }; // referensi melingkar seperti Knex Raw
        const out = toAuditJson({ nama: 'Paket', created_at: raw, pagu: 10 }) as Record<string, unknown>;
        assert.deepEqual(out, { nama: 'Paket', pagu: 10 });
    });

    it('Date menjadi ISO string; null/undefined menjadi null', () => {
        const out = toAuditJson({ tgl: new Date('2026-01-02T00:00:00Z') }) as { tgl: string };
        assert.equal(out.tgl, '2026-01-02T00:00:00.000Z');
        assert.equal(toAuditJson(undefined), null);
        assert.equal(toAuditJson(null), null);
    });
});
