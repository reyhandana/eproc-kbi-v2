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

test('pengumuman tender: periode dan terbit terpisah', () => {
    const belum = evalPengumuman({
        pengumuman: { ada: true, status: 'draf' },
        pendaftaran: { mulai: '2026-10-01', batas_akhir: '2026-10-10' },
        paket: { metode_kode: 'tender' },
    });
    assert.deepEqual(belum.map((i) => i.done), [true, false]);
    const terbit = evalPengumuman({
        pengumuman: { ada: true, status: 'diterbitkan' },
        pendaftaran: { mulai: '2026-10-01', batas_akhir: '2026-10-10' },
        paket: { metode_kode: 'tender' },
    });
    assert.ok(terbit.every((i) => i.done));
});

test('pengumuman terbatas: periode dan undangan terkirim', () => {
    const items = evalPengumuman({
        undangan: { total: 2, terkirim: 0 },
        pendaftaran: { mulai: null, batas_akhir: null },
        paket: { metode_kode: 'tender-terbatas', pakai_publikasi: false },
    });
    assert.deepEqual(items.map((i) => i.id), ['periode', 'undangan']);
    assert.deepEqual(items.map((i) => i.done), [false, false]);
});
