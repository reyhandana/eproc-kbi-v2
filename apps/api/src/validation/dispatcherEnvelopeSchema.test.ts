import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validateDispatcherPlainEnvelope } from './dispatcherEnvelopeSchema.js';
import { sanitizeParamsObject } from './dispatcherMutationSchema.js';

describe('validateDispatcherPlainEnvelope', () => {
    it('menerima envelope valid', () => {
        const r = validateDispatcherPlainEnvelope({
            _t: Date.now(),
            _r: '550e8400-e29b-41d4-a716-446655440000',
            _v: '1.0',
            data: { page: 1 },
        });
        assert.equal(r.ok, true);
    });

    it('menolak _r bukan UUID', () => {
        const r = validateDispatcherPlainEnvelope({
            _t: Date.now(),
            _r: 'bad',
        });
        assert.equal(r.ok, false);
    });
});

describe('sanitizeParamsObject', () => {
    it('menghapus kunci prototype pollution', () => {
        const input = JSON.parse('{"__proto__":{"x":1},"name":"a"}') as Record<string, unknown>;
        const out = sanitizeParamsObject(input);
        assert.equal(out.name, 'a');
        assert.equal(Object.prototype.hasOwnProperty.call(out, '__proto__'), false);
    });

    it('menolak string biasa di atas 16 KiB', () => {
        const long = 'x'.repeat(16_385);
        assert.throws(
            () => sanitizeParamsObject({ name: long }),
            (err: unknown) =>
                err instanceof Error && err.message === 'Nilai teks permintaan terlalu panjang.',
        );
    });

    it('menerima field sql di atas 16 KiB (DB Explorer / skrip)', () => {
        const longSql = `${'SELECT 1; -- '.repeat(2_000)}SELECT 2`;
        assert.ok(longSql.length > 16_384);
        const out = sanitizeParamsObject({ sql: longSql, password: 'x' });
        assert.equal(out.sql, longSql);
    });

    it('menerima file_base64 bersarang di files[]', () => {
        const b64 = 'A'.repeat(20_000);
        const out = sanitizeParamsObject({
            files: [{ file_name: 'a.sql', file_base64: b64 }],
        });
        const files = out.files as Array<Record<string, unknown>>;
        assert.equal(files[0]?.file_base64, b64);
    });

    it('menerima actions RBAC di atas 200 elemen', () => {
        const actions = Array.from({ length: 250 }, (_, i) => ({
            module_id: `mod-${i}`,
            action_id: `action_${i}`,
        }));
        const out = sanitizeParamsObject({
            user_id: 'admin',
            module_ids: ['mod-0'],
            actions,
        });
        const saved = out.actions as Array<Record<string, unknown>>;
        assert.equal(saved.length, 250);
    });

    it('menolak array generik di atas 200 elemen', () => {
        const tags = Array.from({ length: 201 }, (_, i) => `tag-${i}`);
        assert.throws(
            () => sanitizeParamsObject({ tags }),
            (err: unknown) =>
                err instanceof Error && err.message === 'Daftar parameter terlalu panjang.',
        );
    });
});
