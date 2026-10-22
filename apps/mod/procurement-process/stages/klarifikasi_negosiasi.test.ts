import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockersOf, saranOf } from './checklist.js';
import { evaluateNego, negoChecklist, type NegoInput } from './klarifikasi_negosiasi.js';

/** Peserta contoh (lanjut, BA disetujui). */
const p = (over: Partial<NegoInput['peserta'][number]> = {}) => ({
    vendor_id: 'v1',
    nama: 'PT A',
    peringkat: 1,
    jumlah_ronde: 1,
    status: 'lanjut',
    status_ba: 'approved',
    ada_ba: true,
    harga_akhir: 1000,
    ...over,
});

test('nego: tanpa peserta memblokir', () => {
    assert.ok(blockersOf(negoChecklist({ peserta: [] })).length >= 1);
});

test('nego: menunggu / ditunda memblokir', () => {
    const b = blockersOf(negoChecklist({ peserta: [p(), p({ vendor_id: 'v2', status: 'menunggu' }), p({ vendor_id: 'v3', status: 'ditunda' })] }));
    assert.ok(b.some((m) => m.startsWith('2 penyedia masih menunggu')));
});

test('nego: lanjut tanpa BA diajukan memblokir; tidak hadir tidak butuh BA', () => {
    const b = blockersOf(negoChecklist({ peserta: [p({ status_ba: 'draft', ada_ba: false })] }));
    assert.ok(b.some((m) => m.includes('berita acara')));
    assert.deepEqual(blockersOf(negoChecklist({ peserta: [p(), p({ vendor_id: 'v2', status: 'tidak_hadir', ada_ba: false, status_ba: 'draft' })] })), []);
});

test('nego: BA menunggu persetujuan hanya saran', () => {
    const l = negoChecklist({ peserta: [p({ status_ba: 'pending_ba' })] });
    assert.deepEqual(blockersOf(l), []);
    assert.equal(saranOf(l).length, 1);
});

test('nego: ringkasan 4 kartu', () => {
    assert.equal((evaluateNego({ peserta: [p()] }).data.kpi as unknown[]).length, 4);
});
