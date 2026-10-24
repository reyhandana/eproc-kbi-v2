import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockersOf, saranOf } from './checklist.js';
import { evaluateKontrak, evaluatePoSpk, kontrakChecklist, kontrakResmi, poSpkChecklist, type KontrakInput } from './po_spk_kontrak.js';

/** Masukan dasar kontrak berjalan tanpa PO/SPK/TTE. */
const base = (over: Partial<KontrakInput> = {}): KontrakInput => ({
    kontrak: { status: 'active', pola: 'po_spk_agreement_bast', nomor: 'K-1', nilai: 1000, vendor_nama: 'PT A' },
    poSpk: null,
    versi: 0,
    tteSigned: false,
    ...over,
});

test('po_spk: tanpa kontrak memblokir dua butir', () => {
    assert.equal(blockersOf(poSpkChecklist(base({ kontrak: null }))).length, 2);
});

test('po_spk: draf memblokir; issued lolos, nominal kosong hanya saran', () => {
    assert.equal(blockersOf(poSpkChecklist(base({ poSpk: { status: 'draft', nominal: 10 } }))).length, 1);
    const l = poSpkChecklist(base({ poSpk: { status: 'issued', nominal: null } }));
    assert.deepEqual(blockersOf(l), []);
    assert.equal(saranOf(l).length, 1);
});

test('kontrak: belum TTE memblokir; TTE lolos', () => {
    assert.equal(blockersOf(kontrakChecklist(base())).length, 1);
    assert.deepEqual(blockersOf(kontrakChecklist(base({ tteSigned: true }))), []);
});

test('kontrak: SPK sederhana yang ditutup dianggap resmi, pola lain tidak', () => {
    const k = base().kontrak!;
    assert.equal(kontrakResmi(base({ kontrak: { ...k, pola: 'simple_spk', status: 'completed' } })), true);
    assert.equal(kontrakResmi(base({ kontrak: { ...k, pola: 'simple_spk', status: 'active' } })), false);
    assert.equal(kontrakResmi(base({ kontrak: { ...k, status: 'completed' } })), false);
});

test('ringkasan kedua mode memuat 4 kartu', () => {
    assert.equal((evaluatePoSpk(base()).data.kpi as unknown[]).length, 4);
    assert.equal((evaluateKontrak(base()).data.kpi as unknown[]).length, 4);
});
