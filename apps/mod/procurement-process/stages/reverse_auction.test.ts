import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockersOf, saranOf } from './checklist.js';
import { evaluateLelang, lelangChecklist, lelangSelesai, type LelangInput } from './reverse_auction.js';

/** Lelang contoh dengan status dan waktu selesai aktual. */
const lel = (status: string, selesaiAktual: unknown = null): LelangInput['lelang'] => ({ status, selesaiAktual, hargaPembuka: 1000, mulai: null });

test('lelang: belum dikonfigurasi memblokir', () => {
    assert.equal(blockersOf(lelangChecklist({ lelang: null, penawar: [] })).length, 2);
});

test('lelang: berlangsung memblokir, closed lolos', () => {
    assert.equal(blockersOf(lelangChecklist({ lelang: lel('ongoing'), penawar: [] })).length, 1);
    assert.deepEqual(blockersOf(lelangChecklist({ lelang: lel('closed'), penawar: [{ vendor_id: 'a', nama: 'A', harga: 900, jumlah_bid: 2 }] })), []);
});

test('lelang: waktu habis dianggap selesai', () => {
    const now = new Date('2026-01-02T00:00:00Z');
    assert.equal(lelangSelesai({ lelang: lel('ongoing', '2026-01-01T00:00:00Z'), penawar: [], now }), true);
    assert.equal(lelangSelesai({ lelang: lel('ongoing', '2026-01-03T00:00:00Z'), penawar: [], now }), false);
});

test('lelang: tanpa bid hanya saran; ringkasan menghitung penghematan', () => {
    assert.equal(saranOf(lelangChecklist({ lelang: lel('closed'), penawar: [] })).length, 1);
    const ev = evaluateLelang({ lelang: lel('closed'), penawar: [{ vendor_id: 'a', nama: 'A', harga: 900, jumlah_bid: 3 }] });
    const kpi = ev.data.kpi as { label: string; value: string }[];
    assert.equal(kpi.find((k) => k.label === 'Penghematan')!.value, '10%');
});
