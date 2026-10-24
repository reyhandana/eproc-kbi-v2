import assert from 'node:assert/strict';
import test from 'node:test';
import { bisaDiubah, bisaUbahTermin, cekTerminNominal, parseDokumenSpk, parseKontrakData, parsePoSpk, parseTermin, resolvePola, ringkasTermin, terminDariDb } from './helpers.js';

test('resolvePola: dikenal dipakai, lainnya default', () => {
    assert.equal(resolvePola('simple_spk'), 'simple_spk');
    assert.equal(resolvePola('aneh'), 'po_spk_agreement_bast');
    assert.equal(resolvePola(undefined), 'po_spk_agreement_bast');
});

test('bisaDiubah dan bisaUbahTermin', () => {
    assert.equal(bisaDiubah('draft'), true);
    assert.equal(bisaDiubah('active'), true);
    assert.equal(bisaDiubah('completed'), false);
    assert.equal(bisaDiubah('cancelled'), false);
    assert.equal(bisaUbahTermin(['tim-pengadaan']), true);
    assert.equal(bisaUbahTermin(['legal']), false);
});

test('parseKontrakData: nilai ≥ 0, tanggal valid, urutan tanggal', () => {
    const d = parseKontrakData({ contract_nomor: ' K-01 ', contract_nilai: '5000', contract_mulai: '2026-10-01', contract_selesai: '2026-12-31' });
    assert.deepEqual(d, { contract_nomor: 'K-01', contract_nilai: 5000, contract_mulai: '2026-10-01', contract_selesai: '2026-12-31' });
    assert.throws(() => parseKontrakData({ contract_nilai: -1 }));
    assert.throws(() => parseKontrakData({ contract_mulai: 'bukan tanggal' }));
    assert.throws(() => parseKontrakData({ contract_mulai: '2026-12-01', contract_selesai: '2026-11-01' }));
    assert.deepEqual(parseKontrakData({}), { contract_nomor: null, contract_nilai: null, contract_mulai: null, contract_selesai: null });
});

test('parseTermin: nama wajib, persen 0–100, total persen ≤ 100', () => {
    const t = parseTermin([{ nama: ' Uang muka ', persen: 30, nominal: 3000 }, { nama: 'Pelunasan', persen: 70, tanggal: '2026-12-01' }]);
    assert.equal(t[0]!.nama, 'Uang muka');
    assert.equal(t[1]!.tanggal, '2026-12-01');
    assert.throws(() => parseTermin([{ nama: '', persen: 10 }]));
    assert.throws(() => parseTermin([{ nama: 'A', persen: 101 }]));
    assert.throws(() => parseTermin([{ nama: 'A', persen: 60 }, { nama: 'B', persen: 50 }]));
    assert.throws(() => parseTermin(new Array(51).fill({ nama: 'A', persen: 1 })));
    assert.deepEqual(parseTermin(null), []);
});

test('ringkasTermin dan cekTerminNominal', () => {
    const t = parseTermin([{ nama: 'A', persen: 40, nominal: 4000 }, { nama: 'B', persen: 60, nominal: 6000 }]);
    assert.deepEqual(ringkasTermin(t, 10000), { total_persen: 100, total_nominal: 10000, selisih_nominal: 0 });
    assert.equal(ringkasTermin(t, null).selisih_nominal, null);
    assert.doesNotThrow(() => cekTerminNominal(t, 10000));
    assert.doesNotThrow(() => cekTerminNominal(t, null));
    assert.throws(() => cekTerminNominal(t, 9000));
});

test('parsePoSpk dan parseDokumenSpk: daftar putih', () => {
    assert.deepEqual(parsePoSpk({ po_spk_nominal: '1000', po_spk_status: 'AKTIF', po_spk_ruang_lingkup: ' Pengadaan ' }), { po_spk_nominal: 1000, po_spk_status: 'aktif', po_spk_ruang_lingkup: 'Pengadaan' });
    assert.equal(parsePoSpk({}).po_spk_status, 'draft');
    assert.throws(() => parsePoSpk({ po_spk_status: 'aneh' }));
    assert.throws(() => parsePoSpk({ po_spk_nominal: -5 }));
    assert.equal(parseDokumenSpk({}).tipe, 'draft');
    assert.equal(parseDokumenSpk({ tipe: 'Addendum', nama: ' SPK ' }).nama, 'SPK');
    assert.throws(() => parseDokumenSpk({ tipe: 'aneh' }));
});

test('terminDariDb: menerima array, teks JSON, dan data rusak', () => {
    assert.equal(terminDariDb([{ nama: 'A', persen: '30' }])[0]!.persen, 30);
    assert.equal(terminDariDb('[{"termin":"B","jumlah":500}]')[0]!.nominal, 500);
    assert.deepEqual(terminDariDb('bukan json'), []);
    assert.deepEqual(terminDariDb({ a: 1 }), []);
});
