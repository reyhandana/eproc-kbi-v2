import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Knex } from 'knex';
import {
    assertTahapOngoing,
    optUuid,
    pickActorVendor,
    requireOwnVendorId,
    requireUuid,
    urlInVendorFolder,
} from './eprocTahapContext.js';
import { VENDOR_MSG } from './eprocVendorHelpers.js';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';

/** Mock minimal `vendor_user` untuk requireOwnVendorId. */
function mockVendorKnex(row: { vendor_id: string } | null): Knex {
    const chain: Record<string, unknown> = {
        where() {
            return chain;
        },
        leftJoin() {
            return chain;
        },
        select() {
            return chain;
        },
        orderBy() {
            return chain;
        },
        orderByRaw() {
            return chain;
        },
        async first() {
            return row ?? undefined;
        },
    };
    const knexFn = ((table: string) => {
        void table;
        return chain;
    }) as unknown as Knex;
    (knexFn as unknown as { raw: (sql: string) => string }).raw = (sql: string) => sql;
    (knexFn as unknown as { schema: { hasTable: (n: string) => Promise<boolean> } }).schema = {
        async hasTable(name: string) {
            return name === 'vendor_user' || name === 'vendor' || name === 'instansi';
        },
    };
    return knexFn;
}

describe('requireUuid / optUuid', () => {
    it('menerima UUID valid dan menolak teks lain', () => {
        assert.equal(requireUuid(U1), U1);
        assert.throws(() => requireUuid('bukan-uuid'));
        assert.throws(() => requireUuid(''));
        assert.throws(() => requireUuid(undefined));
    });
    it('optUuid: kosong → null, tidak valid → galat', () => {
        assert.equal(optUuid(''), null);
        assert.equal(optUuid(U1), U1);
        assert.throws(() => optUuid('x'));
    });
});

describe('pickActorVendor', () => {
    it('penyedia: selalu id miliknya; permintaan klien lain ditolak', () => {
        assert.equal(pickActorVendor({ vendorActor: true, own: U1, requested: undefined }), U1);
        assert.equal(pickActorVendor({ vendorActor: true, own: U1, requested: U1 }), U1);
        assert.throws(() => pickActorVendor({ vendorActor: true, own: U1, requested: U2 }));
    });
    it('penyedia tanpa akun terhubung ditolak', () => {
        assert.throws(() => pickActorVendor({ vendorActor: true, own: null, requested: undefined }));
    });
    it('staf wajib menyebut vendor_id valid', () => {
        assert.equal(pickActorVendor({ vendorActor: false, own: null, requested: U2 }), U2);
        assert.throws(() => pickActorVendor({ vendorActor: false, own: null, requested: '' }));
    });
    it('isolasi antar penyedia se-instansi: A tidak boleh memakai id B', () => {
        assert.throws(() => pickActorVendor({ vendorActor: true, own: U1, requested: U2 }));
        assert.equal(pickActorVendor({ vendorActor: true, own: U2, requested: U2 }), U2);
    });
});

describe('requireOwnVendorId', () => {
    it('menolak aktor penyedia tanpa mapping vendor_user (NOT_LINKED)', async () => {
        const knex = mockVendorKnex(null);
        await assert.rejects(
            () => requireOwnVendorId(knex, 'user-unlinked'),
            (err: unknown) => {
                const e = err as { message?: string };
                return String(e.message ?? '').includes(VENDOR_MSG.NOT_LINKED);
            },
        );
    });

    it('mengembalikan vendor_id dari tautan vendor_user', async () => {
        const knex = mockVendorKnex({ vendor_id: U1 });
        assert.equal(await requireOwnVendorId(knex, 'user-a'), U1);
    });
});

describe('assertTahapOngoing', () => {
    it('hanya ongoing yang lolos', () => {
        assert.doesNotThrow(() => assertTahapOngoing('ongoing'));
        for (const s of ['pending', 'closed', 'skipped', '', undefined]) {
            assert.throws(() => assertTahapOngoing(s));
        }
    });
});

describe('urlInVendorFolder', () => {
    it('hanya URL di folder penyedia sendiri', () => {
        assert.equal(urlInVendorFolder(`/storage/vendor/${U1}/lampiran_1.pdf`, U1), true);
        assert.equal(urlInVendorFolder(`/storage/vendor/${U2}/lampiran_1.pdf`, U1), false);
        assert.equal(urlInVendorFolder(`/storage/vendor/${U1}/../x.pdf`, U1), false);
        assert.equal(urlInVendorFolder(null, U1), false);
    });
});
