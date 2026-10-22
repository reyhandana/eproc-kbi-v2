import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockersOf } from './checklist.js';
import { evaluatePenetapan, penetapanChecklist, type PenetapanInput } from './penetapan_pemenang.js';

/** Ranking contoh dua penyedia. */
const ranking: PenetapanInput['ranking'] = [
    { vendor_id: 'a', nama: 'PT A', rank: 1, nilai: 90 },
    { vendor_id: 'b', nama: 'PT B', rank: 2, nilai: 80 },
];

test('penetapan: tanpa hasil evaluasi / rekomendasi memblokir', () => {
    assert.equal(blockersOf(penetapanChecklist({ ranking: [], penetapan: null })).length, 3);
});

test('penetapan: direkomendasikan atau menunggu persetujuan belum cukup', () => {
    for (const status of ['direkomendasikan', 'pending_approval']) {
        const b = blockersOf(penetapanChecklist({ ranking, penetapan: { status, vendor_id_pemenang: 'a' } }));
        assert.deepEqual(b.length, 1, status);
    }
});

test('penetapan: dibatalkan memblokir dua butir; ditetapkan lolos', () => {
    assert.equal(blockersOf(penetapanChecklist({ ranking, penetapan: { status: 'dibatalkan', vendor_id_pemenang: 'a' } })).length, 2);
    assert.deepEqual(blockersOf(penetapanChecklist({ ranking, penetapan: { status: 'ditetapkan', vendor_id_pemenang: 'a' } })), []);
});

test('penetapan: ringkasan menandai pemenang', () => {
    const ev = evaluatePenetapan({ ranking, penetapan: { status: 'ditetapkan', vendor_id_pemenang: 'a' } });
    const kpi = ev.data.kpi as { label: string; value: string }[];
    assert.equal(kpi.find((k) => k.label === 'Pemenang')!.value, 'PT A');
});
