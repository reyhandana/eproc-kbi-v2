import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockersOf, saranOf } from './checklist.js';
import { evaluatePenawaran, penawaranChecklist, type PenawaranInput } from './penawaran_harga.js';

/** Peserta contoh (sudah kirim, terbuka, lengkap). */
const p = (over: Partial<PenawaranInput['peserta'][number]> = {}) => ({
    vendor_id: 'v1',
    nama: 'PT A',
    sudah_kirim: true,
    tersegel: false,
    pemeriksaan: 'lengkap',
    dokumen_total: 2,
    dokumen_ok: 2,
    ...over,
});

test('penawaran: tanpa penawaran masuk memblokir', () => {
    const b = blockersOf(penawaranChecklist({ ronde: [], peserta: [p({ sudah_kirim: false })] }));
    assert.ok(b.some((m) => m.includes('Belum ada penyedia yang mengirim')));
});

test('penawaran: sampul tersegel memblokir', () => {
    const b = blockersOf(penawaranChecklist({ ronde: [{ status: 'closed', tersegel: 1 }], peserta: [p({ tersegel: true })] }));
    assert.ok(b.some((m) => m.includes('tersegel')));
});

test('penawaran: ronde berjalan memblokir', () => {
    const b = blockersOf(penawaranChecklist({ ronde: [{ status: 'ongoing', tersegel: 0 }], peserta: [p()] }));
    assert.ok(b.some((m) => m.includes('ronde')));
});

test('penawaran: belum diperiksa / revisi memblokir', () => {
    const b = blockersOf(penawaranChecklist({ ronde: [], peserta: [p({ pemeriksaan: 'menunggu' }), p({ vendor_id: 'v2', pemeriksaan: 'revisi' })] }));
    assert.ok(b.some((m) => m.startsWith('2 penawaran belum diputuskan')));
});

test('penawaran: lengkap → tanpa blocker; tanpa lengkap hanya saran', () => {
    assert.deepEqual(blockersOf(penawaranChecklist({ ronde: [{ status: 'closed', tersegel: 0 }], peserta: [p()] })), []);
    const l = penawaranChecklist({ ronde: [], peserta: [p({ pemeriksaan: 'tidak_lengkap' })] });
    assert.deepEqual(blockersOf(l), []);
    assert.equal(saranOf(l).length, 1);
});

test('penawaran: KPI empat kartu', () => {
    assert.equal((evaluatePenawaran({ ronde: [], peserta: [p()] }).data.kpi as unknown[]).length, 4);
});
