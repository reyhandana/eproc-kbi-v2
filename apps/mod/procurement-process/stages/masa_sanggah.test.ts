import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockersOf, saranOf } from './checklist.js';
import { evaluateSanggah, sanggahChecklist, type SanggahInput } from './masa_sanggah.js';

/** Sanggahan contoh. */
const s = (status: string, id = 's1'): SanggahInput['sanggah'][number] => ({ sanggah_id: id, vendor_nama: 'PT A', alasan: 'Alasan', status, keputusan: null });

test('sanggah: tanpa sanggahan lolos', () => {
    assert.deepEqual(blockersOf(sanggahChecklist({ sanggah: [] })), []);
});

test('sanggah: diajukan/diproses memblokir', () => {
    const b = blockersOf(sanggahChecklist({ sanggah: [s('diajukan'), s('diproses', 's2'), s('ditolak', 's3')] }));
    assert.ok(b[0]!.startsWith('2 sanggahan masih terbuka'));
});

test('sanggah: diterima hanya saran', () => {
    const l = sanggahChecklist({ sanggah: [s('diterima')] });
    assert.deepEqual(blockersOf(l), []);
    assert.equal(saranOf(l).length, 1);
});

test('sanggah: ringkasan menghitung per status', () => {
    const kpi = evaluateSanggah({ sanggah: [s('diajukan'), s('ditolak', 's2')] }).data.kpi as { label: string; value: number }[];
    assert.equal(kpi.find((k) => k.label === 'Terbuka')!.value, 1);
    assert.equal(kpi.find((k) => k.label === 'Ditolak')!.value, 1);
});
