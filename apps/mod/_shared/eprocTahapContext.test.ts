import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertTahapOngoing, optUuid, pickActorVendor, requireUuid, urlInVendorFolder } from './eprocTahapContext.js';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';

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
