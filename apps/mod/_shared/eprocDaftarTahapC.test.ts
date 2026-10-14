import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parsePnlFilter, resolvePnlSort } from './eprocEvaluasiTeknisService.js';
import { rondeBolehDisimpan, urlBaSah } from './eprocNegosiasiHelpers.js';
import { parseNegoFilter, resolveNegoSort, statusNegoPaket } from './eprocNegosiasiService.js';

describe('daftar evaluasi teknis', () => {
    it('urut: hanya kunci whitelist; arah default asc', () => {
        assert.deepEqual(resolvePnlSort('final', 'desc'), { column: 'ep.difinalkan_pada', dir: 'desc' });
        assert.deepEqual(resolvePnlSort('paket', ''), { column: 'p.paket_judul', dir: 'asc' });
        assert.equal(resolvePnlSort('p.paket_judul; drop table x', 'asc'), null);
        assert.equal(resolvePnlSort(undefined, undefined), null);
    });
    it('filter status: kosong → semua; dikenal lolos; asing ditolak', () => {
        assert.equal(parsePnlFilter(''), '');
        assert.equal(parsePnlFilter('FINAL'), 'final');
        assert.equal(parsePnlFilter('belum'), 'belum');
        assert.throws(() => parsePnlFilter('x'));
    });
});

describe('daftar negosiasi', () => {
    it('urut whitelist', () => {
        assert.deepEqual(resolveNegoSort('kode', 'desc'), { column: 'p.paket_kode', dir: 'desc' });
        assert.equal(resolveNegoSort('1; drop', 'asc'), null);
    });
    it('filter status', () => {
        assert.equal(parseNegoFilter(''), '');
        assert.equal(parseNegoFilter('Berlangsung'), 'berlangsung');
        assert.throws(() => parseNegoFilter('x'));
    });
    it('status paket dari hitungan baris dan yang terkunci', () => {
        assert.equal(statusNegoPaket(0, 0), 'belum');
        assert.equal(statusNegoPaket(3, 1), 'berlangsung');
        assert.equal(statusNegoPaket(3, 3), 'selesai');
    });
});


describe('aturan negosiasi: ronde dan berkas BA', () => {
    it('ronde hanya yang ada atau tepat berikutnya', () => {
        assert.equal(rondeBolehDisimpan(1, 0), true);
        assert.equal(rondeBolehDisimpan(2, 1), true);
        assert.equal(rondeBolehDisimpan(1, 3), true);
        assert.equal(rondeBolehDisimpan(99, 1), false);
        assert.equal(rondeBolehDisimpan(0, 0), false);
    });
    it('URL BA hanya dari unggahan tahap paket ini', () => {
        const paket = '11111111-1111-4111-8111-111111111111';
        assert.equal(urlBaSah(`/storage/vendor/nego_${paket}/lampiran_1.pdf`, paket), true);
        assert.equal(urlBaSah('javascript:alert(1)', paket), false);
        assert.equal(urlBaSah(`/storage/vendor/nego_${paket}/../x.pdf`, paket), false);
        assert.equal(urlBaSah('/storage/vendor/nego_lain/x.pdf', paket), false);
    });
});
