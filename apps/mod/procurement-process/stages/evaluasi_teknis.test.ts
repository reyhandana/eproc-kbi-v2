import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockersOf } from './checklist.js';
import { evaluateEvTeknis, evTeknisChecklist, progresNilai, type EvTeknisInput } from './evaluasi_teknis.js';

/** Masukan dasar: 1 parameter 100%, 1 sub, 2 penyedia. */
const base = (over: Partial<EvTeknisInput> = {}): EvTeknisInput => ({
    status: 'draf',
    heads: [{ id: 'h1', penilaian_text: 'Teknis', bobot_pct: 100, subs: [{ id: 's1', penilaian_text: 'Metode', nilai_ref: null }] }],
    peserta: [
        { vendor_id: 'a', nama: 'A' },
        { vendor_id: 'b', nama: 'B' },
    ],
    nilai: { s1_a: 80, s1_b: 70 },
    ...over,
});

test('evaluasi teknis: draf lengkap tapi belum final memblokir hanya finalisasi', () => {
    const b = blockersOf(evTeknisChecklist(base()));
    assert.equal(b.length, 1);
    assert.ok(b[0]!.includes('Finalkan'));
});

test('evaluasi teknis: final + lengkap → tanpa blocker', () => {
    assert.deepEqual(blockersOf(evTeknisChecklist(base({ status: 'final' }))), []);
});

test('evaluasi teknis: nilai kosong memblokir dan menghitung progres', () => {
    const i = base({ nilai: { s1_a: 80 } });
    assert.deepEqual(progresNilai(i), { terisi: 1, total: 2 });
    assert.ok(blockersOf(evTeknisChecklist(i)).some((m) => m.includes('1 dari 2')));
});

test('evaluasi teknis: tanpa parameter atau bobot ≠ 100 memblokir', () => {
    assert.ok(blockersOf(evTeknisChecklist(base({ heads: [] }))).length >= 1);
    const h = base().heads;
    h[0]!.bobot_pct = 60;
    assert.ok(blockersOf(evTeknisChecklist(base({ heads: h }))).some((m) => m.includes('100%')));
});

test('evaluasi teknis: peringkat dihitung dari skor', () => {
    const ev = evaluateEvTeknis(base({ status: 'final' }));
    const baris = (ev.data.tabel as { baris: { id: string; rank: string }[] }).baris;
    assert.equal(baris.find((r) => r.id === 'a')!.rank, '1');
    assert.equal(baris.find((r) => r.id === 'b')!.rank, '2');
});
