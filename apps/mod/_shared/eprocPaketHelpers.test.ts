import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    isPaketStatusKatalog,
    paketStatusNomor,
    paketStatusesAtLeast,
    PAKET_STATUS_NOMOR,
    assertPaketCancellable,
    assertPaketEditable,
    assertPaketRetenderable,
    assertSameMetode,
    buildPaketTahapRows,
    canCancelPaket,
    canRetenderPaket,
    formatPaketKode,
    mergePersyaratan,
    mergeTextLists,
    mergeTim,
    resolvePaketJudul,
    resolvePaketSort,
} from './eprocPaketHelpers.js';

describe('kode, sort, judul', () => {
    it('format kode', () => {
        assert.equal(formatPaketKode(2026, 7), 'PKT-2026-0007');
        assert.equal(formatPaketKode(2026, 12345), 'PKT-2026-12345');
    });
    it('sort whitelist dan join yang tidak tersedia', () => {
        const all = { hasMetode: true, hasUnit: true, hasDetail: true };
        assert.deepEqual(resolvePaketSort('hps', 'desc', all), { column: 'p.paket_hps', dir: 'desc' });
        assert.equal(resolvePaketSort('hps; drop', 'asc', all), null);
        assert.equal(resolvePaketSort('metode', 'asc', { ...all, hasMetode: false }), null);
        assert.equal(resolvePaketSort('periode', 'asc', { ...all, hasDetail: false }), null);
        assert.equal(resolvePaketSort('kode', 'zzz', all)?.dir, 'asc');
    });
    it('judul: payload dulu, lalu ProcReq; kosong ditolak', () => {
        assert.equal(resolvePaketJudul(' A ', 'B'), 'A');
        assert.equal(resolvePaketJudul('', 'B'), 'B');
        assert.throws(() => resolvePaketJudul('', ' '));
    });
});

describe('matriks aksi per status', () => {
    it('edit hanya draft', () => {
        assert.doesNotThrow(() => assertPaketEditable('draft'));
        for (const s of ['published', 'berjalan', 'selesai']) assert.throws(() => assertPaketEditable(s));
    });
    it('batal: sebelum kontrak dan belum selesai', () => {
        for (const s of ['draft', 'disetujui', 'published', 'berjalan', 'evaluasi']) assert.equal(canCancelPaket(s), true);
        for (const s of ['selesai', 'dibatalkan', 'tender_ulang']) assert.equal(canCancelPaket(s), false);
        assert.doesNotThrow(() => assertPaketCancellable('berjalan', false));
        assert.throws(() => assertPaketCancellable('berjalan', true));
        assert.throws(() => assertPaketCancellable('selesai', false));
    });
    it('tender ulang: published/berjalan/evaluasi tanpa kontrak', () => {
        assert.equal(canRetenderPaket('published'), true);
        assert.equal(canRetenderPaket('draft'), false);
        assert.throws(() => assertPaketRetenderable('draft', false));
        assert.throws(() => assertPaketRetenderable('berjalan', true));
    });
});

describe('penggabungan ProcReq', () => {
    it('metode harus sama dan terisi', () => {
        assert.equal(assertSameMetode(['m1', 'm1']), 'm1');
        assert.throws(() => assertSameMetode(['m1', 'm2']));
        assert.throws(() => assertSameMetode(['m1', null]));
        assert.throws(() => assertSameMetode([]));
    });
    it('persyaratan unik tanpa beda huruf, wajib digabung', () => {
        const r = mergePersyaratan([
            [{ nama: 'NIB', wajib: false }, { nama: 'SIUP', wajib: true }],
            [{ nama: 'nib', wajib: true }, { nama: ' ', wajib: true }],
        ]);
        assert.equal(r.length, 2);
        assert.equal(r.find((x) => x.nama === 'NIB')?.wajib, true);
    });
    it('tim, daftar teks, dan tahap', () => {
        assert.deepEqual(mergeTim([[{ user_id: 'a', peran: 'user' }], [{ user_id: 'a', peran: 'user' }, { user_id: 'a', peran: 'pengadaan' }]]).length, 2);
        assert.deepEqual(mergeTextLists([['a', 'b'], ['b', 'c'], null]), ['a', 'b', 'c']);
        assert.equal(mergeTextLists([[], null]), null);
        const rows = buildPaketTahapRows(
            [{ tahap_id: 't2', urutan: 5, wajib: true }, { tahap_id: 't1', urutan: 2 }, { tahap_id: 't1', urutan: 9 }],
            [{ tahap_id: 'd1', urutan: 1 }],
        );
        assert.deepEqual(rows.map((r) => [r.tahap_id, r.urutan]), [['t1', 1], ['t2', 2]]);
        assert.deepEqual(buildPaketTahapRows([], [{ tahap_id: 'd1', urutan: 3 }]).map((r) => r.tahap_id), ['d1']);
    });
});

describe('status_nomor katalog', () => {
    it('draft < published; katalog = published ke atas', () => {
        assert.equal(paketStatusNomor('draft'), 1);
        assert.equal(paketStatusNomor('published'), 6);
        assert.equal(isPaketStatusKatalog('draft'), false);
        assert.equal(isPaketStatusKatalog('disetujui'), false);
        assert.equal(isPaketStatusKatalog('published'), true);
        assert.equal(isPaketStatusKatalog('berjalan'), true);
        assert.ok(paketStatusesAtLeast().includes('published'));
        assert.ok(!paketStatusesAtLeast().includes('draft'));
        assert.equal(PAKET_STATUS_NOMOR.published, 6);
    });
});
