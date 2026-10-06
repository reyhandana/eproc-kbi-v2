import assert from 'node:assert/strict';
import test from 'node:test';
import { bisaDiubah, hitungStatus, parseAlasan, parseDokumen, parseKeputusan } from './eprocSanggahHelpers.js';

test('bisaDiubah: hanya diajukan/diproses', () => {
    assert.equal(bisaDiubah('diajukan'), true);
    assert.equal(bisaDiubah('diproses'), true);
    assert.equal(bisaDiubah('diterima'), false);
    assert.equal(bisaDiubah('ditolak'), false);
});

test('parseAlasan: wajib dan dipangkas', () => {
    assert.equal(parseAlasan('  Harga tidak wajar '), 'Harga tidak wajar');
    assert.throws(() => parseAlasan(' '));
    assert.equal(parseAlasan('x'.repeat(5000)).length, 4000);
});

test('parseKeputusan: status dikenal, keterangan wajib untuk diterima/ditolak, batal hanya saat diterima', () => {
    assert.deepEqual(parseKeputusan({ status: 'diproses' }), { status: 'diproses', tindak_lanjut: null, batalkan_penetapan: false });
    assert.throws(() => parseKeputusan({ status: 'diterima' }));
    assert.throws(() => parseKeputusan({ status: 'ditolak', tindak_lanjut: ' ' }));
    assert.throws(() => parseKeputusan({ status: 'aneh' }));
    assert.deepEqual(parseKeputusan({ status: 'diterima', tindak_lanjut: ' Sesuai ', batalkan_penetapan: true }), { status: 'diterima', tindak_lanjut: 'Sesuai', batalkan_penetapan: true });
    assert.equal(parseKeputusan({ status: 'ditolak', tindak_lanjut: 'Tidak sesuai', batalkan_penetapan: true }).batalkan_penetapan, false);
});

test('parseDokumen: jenis wajib, tanggal opsional tetapi valid', () => {
    assert.deepEqual(parseDokumen({ jenis: ' Surat Sanggah ', nomor: '12/A' }), { jenis: 'Surat Sanggah', nama: null, nomor: '12/A', tanggal: null });
    assert.ok(parseDokumen({ jenis: 'X', tanggal: '2026-10-06' }).tanggal instanceof Date);
    assert.throws(() => parseDokumen({ jenis: '' }));
    assert.throws(() => parseDokumen({ jenis: 'X', tanggal: 'bukan tanggal' }));
});

test('hitungStatus: semua status selalu ada', () => {
    assert.deepEqual(hitungStatus([{ status: 'diajukan', c: '2' }, { status: 'ditolak', c: 1 }]), { diajukan: 2, diproses: 0, diterima: 0, ditolak: 1 });
    assert.deepEqual(hitungStatus([{ status: 'diajukan', c: 1 }, { status: 'diajukan', c: 1 }, { status: 'aneh', c: 5 }]), { diajukan: 2, diproses: 0, diterima: 0, ditolak: 0 });
});
