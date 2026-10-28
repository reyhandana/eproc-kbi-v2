import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    CATATAN_SELISIH,
    efisiensiKontrak,
    kelompokStatusPaket,
    nilaiPaketDanLabel,
    parseExecFilter,
    persen,
    predikatSkor,
    progressTahap,
    requestLinkedToPlanItemSql,
    rupSudahPengadaanSql,
} from './helpers.js';

describe('persen', () => {
    it('null bila penyebut 0', () => {
        assert.equal(persen(1, 0), null);
    });
    it('membulatkan satu desimal', () => {
        assert.equal(persen(1, 3), 33.3);
    });
});

describe('kelompokStatusPaket', () => {
    it('memetakan status paket', () => {
        assert.equal(kelompokStatusPaket('published'), 'berjalan');
        assert.equal(kelompokStatusPaket('berjalan'), 'berjalan');
        assert.equal(kelompokStatusPaket('evaluasi'), 'berjalan');
        assert.equal(kelompokStatusPaket('selesai'), 'selesai');
        assert.equal(kelompokStatusPaket('draft'), 'awal');
        assert.equal(kelompokStatusPaket('dibatalkan'), 'lain');
        assert.equal(kelompokStatusPaket('tender_ulang'), 'lain');
    });
});

describe('predikatSkor', () => {
    it('memakai batas 81, 71, 61', () => {
        assert.equal(predikatSkor(81), 'Sangat Baik');
        assert.equal(predikatSkor(71), 'Baik');
        assert.equal(predikatSkor(61), 'Cukup');
        assert.equal(predikatSkor(60), 'Perlu Perbaikan');
    });
});

describe('efisiensiKontrak', () => {
    it('menyembunyikan persen bila HPS 0', () => {
        assert.deepEqual(efisiensiKontrak(0, 10), { selisih: -10, persen: null });
    });
    it('selisih = HPS - nilai', () => {
        assert.deepEqual(efisiensiKontrak(100, 80), { selisih: 20, persen: 20 });
    });
});

describe('nilaiPaketDanLabel', () => {
    it('memakai HPS bila pagu null', () => {
        assert.deepEqual(nilaiPaketDanLabel(null, 5), { nilai: 5, label: 'HPS' });
    });
    it('memakai pagu bila ada, termasuk 0', () => {
        assert.deepEqual(nilaiPaketDanLabel(0, 5), { nilai: 0, label: 'Pagu' });
    });
});

describe('progressTahap', () => {
    it('null bila tidak ada tahap', () => {
        assert.equal(progressTahap(0, 0), null);
    });
    it('persen tahap closed', () => {
        assert.equal(progressTahap(1, 4), 25);
    });
});

describe('parseExecFilter', () => {
    it('tahun kosong menjadi tahun berjalan', () => {
        const f = parseExecFilter({}, 2026);
        assert.equal(f.tahun, 2026);
        assert.equal(f.organisasi_id, null);
    });
    it('mengabaikan uuid kosong', () => {
        const f = parseExecFilter({ organisasi_id: '  ', tahun: '2024' }, 2026);
        assert.equal(f.tahun, 2024);
        assert.equal(f.organisasi_id, null);
    });
});

describe('catatan', () => {
    it('kalimat selisih tetap', () => {
        assert.match(CATATAN_SELISIH, /belum merupakan penghematan/);
    });
});

describe('rupSudahPengadaanSql', () => {
    it('PR merujuk plan_item tanpa request.tenant_id', () => {
        const sql = requestLinkedToPlanItemSql();
        assert.match(sql, /r\.plan_item_id = pi\.plan_item_id/);
        assert.doesNotMatch(sql, /r\.tenant_id/);
    });
    it('menggabungkan predikat tabel yang ada', () => {
        const sql = rupSudahPengadaanSql({ request: true, paket: true, paket_item_source: true });
        assert.match(sql, /FROM request r/);
        assert.match(sql, /FROM paket px/);
        assert.match(sql, /FROM paket_item_source ps/);
        assert.doesNotMatch(sql, /r\.tenant_id/);
    });
    it('FALSE bila tidak ada tabel pengadaan', () => {
        assert.equal(rupSudahPengadaanSql({}), 'FALSE');
    });
});
