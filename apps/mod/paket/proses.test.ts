import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildModuleLinks, maskPenawaran, moduleLinkFor, summarizeTahapan } from './proses-service.js';

describe('moduleLinkFor', () => {
    it('memetakan kode tahap ke modul proses', () => {
        assert.equal(moduleLinkFor('aanwijzing')?.module_id, 'stage-aanwijzing');
        assert.equal(moduleLinkFor('pengumuman')?.module_id, 'stage-pengumuman');
        assert.equal(moduleLinkFor('undangan')?.module_id, 'stage-pengumuman');
        assert.equal(moduleLinkFor('bidding')?.module_id, 'stage-bidding');
        assert.equal(moduleLinkFor('penawaran_harga')?.module_id, 'stage-bidding');
        assert.equal(moduleLinkFor('beauty_contest')?.module_id, 'stage-beauty-contest');
        assert.equal(moduleLinkFor('e_bidding')?.module_id, 'stage-bidding');
        assert.equal(moduleLinkFor('reverse_auction')?.module_id, 'stage-reverse-auction');
        assert.equal(moduleLinkFor('evaluasi')?.module_id, 'stage-evaluasi');
        assert.equal(moduleLinkFor('klarifikasi_negosiasi')?.module_id, 'stage-negosiasi');
        assert.equal(moduleLinkFor('masa_sanggah')?.module_id, 'stage-masa-sanggah');
        assert.equal(moduleLinkFor('kualifikasi')?.module_id, 'stage-kualifikasi');
        assert.equal(moduleLinkFor('prakualifikasi')?.module_id, 'stage-kualifikasi');
        assert.equal(moduleLinkFor('pascakualifikasi')?.module_id, 'stage-kualifikasi');
        assert.equal(moduleLinkFor('penetapan_pemenang')?.module_id, 'penetapan');
        assert.equal(moduleLinkFor('po_spk')?.module_id, 'contract-closure');
        assert.equal(moduleLinkFor('kontrak')?.module_id, 'contract-closure');
        assert.equal(moduleLinkFor('kick_off')?.module_id, 'contract-closure');
        assert.equal(moduleLinkFor('agreement')?.module_id, 'contract-closure');
        assert.equal(moduleLinkFor('bast')?.module_id, 'contract-bast');
    });
    it('kode asing tidak punya modul proses', () => {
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

describe('buildModuleLinks / tautan dari md_tahap_module', () => {
    it('modul pertama menurut urutan menu lalu module_id; label = nama modul', () => {
        const links = buildModuleLinks([
            { tahap_kode: 'po_spk', module_id: 'kontrak', name: 'Kontrak & Penutupan', sort_order: 20 },
            { tahap_kode: 'po_spk', module_id: 'aaa', name: 'Lain', sort_order: 30 },
            { tahap_kode: 'penetapan_pemenang', module_id: 'penetapan', name: null, sort_order: null },
        ]);
        assert.deepEqual(links.po_spk, { module_id: 'kontrak', label: 'Kontrak & Penutupan' });
        assert.deepEqual(links.penetapan_pemenang, { module_id: 'penetapan', label: 'penetapan' });
    });
    it('baris tanpa kode diabaikan; DB menimpa peta bawaan, kode lain tetap bawaan', () => {
        const links = { ...buildModuleLinks([{ tahap_kode: '', module_id: 'x', name: 'X', sort_order: 1 }, { tahap_kode: 'bast', module_id: 'kontrak-baru', name: 'Kontrak Baru', sort_order: 1 }]) };
        assert.equal(Object.keys(links).length, 1);
        assert.equal(moduleLinkFor('bast', links)?.module_id, 'kontrak-baru');
        assert.equal(moduleLinkFor('aanwijzing')?.module_id, 'stage-aanwijzing');
        assert.equal(moduleLinkFor('xyz', links), null);
    });
});
