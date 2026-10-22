import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHECKLIST_SARAN, evaluateCloseChecklist as evalAanwijzing } from './eprocAanwijzingStageConfig.js';
import { evaluateCloseChecklist as evalPengumuman } from './eprocPengumumanStageConfig.js';

test('aanwijzing: jadwal & lokasi wajib, presensi/BA hanya saran', () => {
    const items = evalAanwijzing({ aanwijzing: { metode: 'offline', mulai: '2026-01-01T08:00:00Z', lokasi: 'Aula' }, kehadiran: {}, berkas: {} });
    const wajib = items.filter((i) => i.required).map((i) => i.id);
    assert.deepEqual(wajib, ['jadwal', 'lokasi']);
    for (const id of CHECKLIST_SARAN) assert.equal(items.find((i) => i.id === id)?.required, false);
});

test('aanwijzing: tanpa jadwal item wajib belum terpenuhi', () => {
    const items = evalAanwijzing({ aanwijzing: null, kehadiran: {}, berkas: {} });
    assert.equal(items.find((i) => i.id === 'jadwal')?.done, false);
});

test('pengumuman tender: semua item butuh pengumuman diterbitkan', () => {
    const belum = evalPengumuman({ pengumuman: { ada: true, status: 'draf' }, paket: { metode_kode: 'tender' } });
    assert.equal(belum.filter((i) => i.done).length, 1);
    const terbit = evalPengumuman({ pengumuman: { ada: true, status: 'diterbitkan' }, paket: { metode_kode: 'tender' } });
    assert.ok(terbit.every((i) => i.done));
});

test('pengumuman terbatas: butuh vendor dan email terkirim', () => {
    const items = evalPengumuman({ undangan: { total: 2, terkirim: 0 }, paket: { metode_kode: 'tender-terbatas' } });
    assert.deepEqual(items.map((i) => i.done), [true, false, false]);
});
