import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { maskPenawaran, moduleLinkFor, summarizeTahapan } from './proses-service.js';

describe('moduleLinkFor', () => {
    it('memetakan kode tahap ke modul proses', () => {
        assert.equal(moduleLinkFor('aanwijzing')?.module_id, 'aanwijzing');
        assert.equal(moduleLinkFor('undangan')?.module_id, 'tender');
        assert.equal(moduleLinkFor('penawaran_harga')?.module_id, 'pemasukan-penawaran');
        assert.equal(moduleLinkFor('beauty_contest')?.module_id, 'beauty-contest');
        assert.equal(moduleLinkFor('e_bidding')?.module_id, 'bidding');
        assert.equal(moduleLinkFor('reverse_auction')?.module_id, 'reverse-auction');
        assert.equal(moduleLinkFor('evaluasi_teknis')?.module_id, 'evaluasi-teknis');
        assert.equal(moduleLinkFor('klarifikasi_negosiasi')?.module_id, 'negosiasi');
        assert.equal(moduleLinkFor('masa_sanggah')?.module_id, 'masa-sanggah');
        assert.equal(moduleLinkFor('prakualifikasi')?.module_id, 'prakualifikasi');
        assert.equal(moduleLinkFor('pascakualifikasi')?.module_id, 'pascakualifikasi');
        assert.equal(moduleLinkFor('penetapan_pemenang')?.module_id, 'penetapan');
        assert.equal(moduleLinkFor('po_spk')?.module_id, 'kontrak');
        assert.equal(moduleLinkFor('kontrak')?.module_id, 'kontrak');
    });
    it('pengumuman dan kode asing tidak punya modul proses', () => {
        assert.equal(moduleLinkFor('pengumuman'), null);
        assert.equal(moduleLinkFor('xyz'), null);
    });
});

describe('maskPenawaran', () => {
    it('tersegel: harga dan TKDN disembunyikan', () => {
        const r = maskPenawaran({ bidding_submission_disegel: true, bidding_submission_harga: 1000, bidding_submission_tkdn: 40 });
        assert.equal(r.bidding_submission_harga, null);
        assert.equal(r.bidding_submission_tkdn, null);
        assert.equal(r.harga_terlihat, false);
    });
    it('tidak tersegel: tampil; nilai kosong dianggap tersegel (aman)', () => {
        const r = maskPenawaran({ bidding_submission_disegel: false, bidding_submission_harga: 1000 });
        assert.equal(r.bidding_submission_harga, 1000);
        assert.equal(r.harga_terlihat, true);
        assert.equal(maskPenawaran({ bidding_submission_harga: 5 }).bidding_submission_harga, null);
    });
});

describe('summarizeTahapan', () => {
    it('hitung selesai (closed + skipped), persen, dan tahap aktif', () => {
        const r = summarizeTahapan([
            { paket_tahap_status: 'closed', tahap_nama: 'A' },
            { paket_tahap_status: 'skipped', tahap_nama: 'B' },
            { paket_tahap_status: 'ongoing', tahap_nama: 'C' },
            { paket_tahap_status: 'pending', tahap_nama: 'D' },
        ]);
        assert.deepEqual(r, { selesai: 2, total: 4, persen: 50, aktif: 'C' });
        assert.deepEqual(summarizeTahapan([]), { selesai: 0, total: 0, persen: 0, aktif: null });
    });
});
