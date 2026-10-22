import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockersOf, saranOf } from './checklist.js';
import { evaluateKual, kualChecklist, type KualInput } from './kualifikasi.js';

/** Peserta contoh. */
const p = (over: Partial<KualInput['peserta'][number]> = {}) => ({ vendor_id: 'v1', nama: 'PT A', skor: 80, hasil: 'lolos', ...over });
/** Setup contoh berjalan. */
const kual = (status = 'berjalan') => ({ status, passingGrade: 70 });

test('kualifikasi: belum diatur / draf memblokir', () => {
    assert.ok(blockersOf(kualChecklist({ kual: null, peserta: [p()] })).some((m) => m.includes('Atur penilaian')));
    assert.ok(blockersOf(kualChecklist({ kual: kual('draft'), peserta: [p()] })).some((m) => m.includes('draf')));
});

test('kualifikasi: peserta menunggu memblokir', () => {
    const b = blockersOf(kualChecklist({ kual: kual(), peserta: [p(), p({ vendor_id: 'v2', hasil: 'menunggu' })] }));
    assert.ok(b.some((m) => m.startsWith('1 penyedia belum diputuskan')));
});

test('kualifikasi: semua diputuskan → tanpa blocker; status selesai hanya saran', () => {
    const l = kualChecklist({ kual: kual(), peserta: [p(), p({ vendor_id: 'v2', hasil: 'gugur' })] });
    assert.deepEqual(blockersOf(l), []);
    assert.equal(saranOf(l).length, 1);
});

test('kualifikasi: tanpa peserta memblokir; ringkasan 4 kartu', () => {
    assert.ok(blockersOf(kualChecklist({ kual: kual(), peserta: [] })).length >= 1);
    assert.equal((evaluateKual({ kual: kual(), peserta: [p()] }, 'Prakualifikasi').data.kpi as unknown[]).length, 4);
});
