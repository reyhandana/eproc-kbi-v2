import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canAjukanSanggah, canCatatSanggah, foldMasaCounts, parseMasaStatus, pilihJenis, resolveMasaSort } from './eprocSanggahHelpers.js';

describe('resolveMasaSort', () => {
    it('hanya kunci whitelist; arah default asc', () => {
        assert.deepEqual(resolveMasaSort('status', 'desc'), { column: 'pt.paket_tahap_status', dir: 'desc' });
        assert.deepEqual(resolveMasaSort('paket', ''), { column: 'p.paket_judul', dir: 'asc' });
        assert.equal(resolveMasaSort('p.paket_judul; drop table x', 'asc'), null);
        assert.equal(resolveMasaSort(undefined, undefined), null);
    });
});

describe('parseMasaStatus / foldMasaCounts', () => {
    it('filter kosong → semua; nilai dikenal lolos; asing ditolak', () => {
        assert.equal(parseMasaStatus(''), '');
        assert.equal(parseMasaStatus('ONGOING'), 'ongoing');
        assert.throws(() => parseMasaStatus('apa-saja'));
    });
    it('hitungan selalu memuat semua status', () => {
        assert.deepEqual(foldMasaCounts([{ status: 'ongoing', c: '2' }, { status: 'closed', c: 1 }, { status: 'aneh', c: 9 }]), { pending: 0, ongoing: 2, closed: 1, skipped: 0 });
    });
});

describe('aturan ajukan / catat', () => {
    it('penyedia: masa berjalan + peserta + tanpa sanggah aktif', () => {
        assert.equal(canAjukanSanggah({ masaBerjalan: true, peserta: true, adaAktif: false }), true);
        assert.equal(canAjukanSanggah({ masaBerjalan: false, peserta: true, adaAktif: false }), false);
        assert.equal(canAjukanSanggah({ masaBerjalan: true, peserta: false, adaAktif: false }), false);
        assert.equal(canAjukanSanggah({ masaBerjalan: true, peserta: true, adaAktif: true }), false);
    });
    it('panitia hanya mencatat saat tahap ongoing', () => {
        assert.equal(canCatatSanggah('ongoing'), true);
        for (const s of ['pending', 'closed', 'skipped', '', undefined]) assert.equal(canCatatSanggah(s), false);
    });
});

describe('pilihJenis', () => {
    it('daftar lazim lolos, selain itu Lainnya', () => {
        assert.equal(pilihJenis('Surat Kuasa'), 'Surat Kuasa');
        assert.equal(pilihJenis('apa saja'), 'Lainnya');
        assert.equal(pilihJenis(undefined), 'Lainnya');
    });
});
