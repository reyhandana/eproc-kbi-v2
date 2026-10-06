import assert from 'node:assert/strict';
import test from 'node:test';
import {
    cekFinal,
    cekNilaiRange,
    cekStruktur,
    nilaiParameter,
    rankPenyedia,
    romawi,
    skorParameter,
    skorSub,
    templateHargaPenawaran,
    totalBobot,
    totalSkor,
    type PnlHead,
} from './eprocPenilaianMath.js';

/** Dua parameter: A (60%, dua sub) dan B (40%, satu sub). */
const heads: PnlHead[] = [
    { id: 'a', penilaian_text: 'A', bobot_pct: 60, subs: [{ id: 'a1', penilaian_text: 'a1', nilai_ref: null }, { id: 'a2', penilaian_text: 'a2', nilai_ref: null }] },
    { id: 'b', penilaian_text: 'B', bobot_pct: 40, subs: [{ id: 'b1', penilaian_text: 'b1', nilai_ref: null }] },
];

test('nilaiParameter: rata-rata sub terisi; kosong → null', () => {
    assert.equal(nilaiParameter(heads[0]!, 'v', { a1_v: 80, a2_v: 60 }), 70);
    assert.equal(nilaiParameter(heads[0]!, 'v', { a1_v: 80, a2_v: '' }), 80);
    assert.equal(nilaiParameter(heads[0]!, 'v', {}), null);
});

test('skorParameter dan totalSkor: bobot dihitung per parameter, bukan per sub', () => {
    const nilai = { a1_v: 80, a2_v: 60, b1_v: 100 };
    assert.equal(skorParameter(heads[0]!, 'v', nilai), 42);
    assert.equal(skorParameter(heads[1]!, 'v', nilai), 40);
    assert.equal(totalSkor(heads, 'v', nilai), 82);
    assert.equal(totalSkor(heads, 'x', nilai), null);
});

test('skorSub: jumlah skor sub = skor parameter bila semua sub terisi', () => {
    const s1 = skorSub(heads[0]!, 80)!;
    const s2 = skorSub(heads[0]!, 60)!;
    assert.equal(s1 + s2, 42);
    assert.equal(skorSub(heads[0]!, null), null);
});

test('rankPenyedia: nilai sama berperingkat sama, tanpa nilai null', () => {
    assert.deepEqual(rankPenyedia([{ vendor_id: 'a', total: 90 }, { vendor_id: 'b', total: 90 }, { vendor_id: 'c', total: 70 }, { vendor_id: 'd', total: null }]), { a: 1, b: 1, c: 3, d: null });
});

test('romawi', () => {
    assert.equal(romawi(1), 'I');
    assert.equal(romawi(4), 'IV');
    assert.equal(romawi(11), '11');
    assert.equal(romawi(null), '-');
});

test('validasi struktur, nilai, dan syarat finalisasi', () => {
    assert.equal(totalBobot(heads), 100);
    assert.equal(cekStruktur(heads), null);
    assert.ok(cekStruktur([{ id: 'x', penilaian_text: ' ', bobot_pct: 10, subs: [] }]));
    assert.ok(cekStruktur([{ id: 'x', penilaian_text: 'X', bobot_pct: 101, subs: [] }]));
    assert.ok(cekNilaiRange({ a: 101 }));
    assert.equal(cekNilaiRange({ a: 100, b: '' }), null);
    const lengkap = { a1_v: 1, a2_v: 2, b1_v: 3 };
    assert.equal(cekFinal(heads, ['v'], lengkap), null);
    assert.ok(cekFinal(heads, ['v'], { a1_v: 1 }));
    assert.ok(cekFinal([{ ...heads[0]!, bobot_pct: 50 }], ['v'], lengkap));
    assert.ok(cekFinal([], ['v'], {}));
    assert.ok(cekFinal(heads, [], {}));
});

test('templateHargaPenawaran: bobot 40, lima sub dengan nilai ref', () => {
    const t = templateHargaPenawaran(1);
    assert.equal(t.bobot_pct, 40);
    assert.deepEqual(t.subs.map((s) => s.nilai_ref), [30, 25, 20, 15, 10]);
    assert.ok(t.id.startsWith('new-'));
});
