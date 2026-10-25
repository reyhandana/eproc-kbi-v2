import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockersOf, saranOf } from './checklist.js';
import {
    defaultKerahasiaanDariMetode,
    defaultSkemaDariMetode,
    evaluatePenawaran,
    isSampulTerbuka,
    partisipasiPersen,
    parseKerahasiaan,
    parseSkema,
    penawaranChecklist,
    type PenawaranInput,
} from './penawaran_harga.js';


/** Peserta contoh (sudah kirim, terbuka, lengkap). */
const p = (over: Partial<PenawaranInput['peserta'][number]> = {}) => ({
    vendor_id: 'v1',
    nama: 'PT A',
    sudah_kirim: true,
    tersegel: false,
    pemeriksaan: 'lengkap',
    dokumen_total: 2,
    dokumen_ok: 2,
    dikirim_pada: null,
    harga: 1000,
    revisi: 1,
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

test('penawaran: dua file + pembukaan teknis = sampul terbuka meski harga tersegel', () => {
    const i = { ronde: [{ status: 'closed', tersegel: 1 }], peserta: [p({ tersegel: true })], skema: 'dua_file' as const, pembukaan: 'teknis' as const };
    assert.equal(isSampulTerbuka(i), true);
    assert.deepEqual(blockersOf(penawaranChecklist(i)).filter((m) => m.includes('tersegel')), []);
});

test('penawaran: partisipasi 2 dari 5 = 40 persen', () => {
    assert.equal(parseSkema('dua_file'), 'dua_file');
    assert.equal(
        partisipasiPersen([
            p(),
            p({ vendor_id: 'v2' }),
            p({ vendor_id: 'v3', sudah_kirim: false }),
            p({ vendor_id: 'v4', sudah_kirim: false }),
            p({ vendor_id: 'v5', sudah_kirim: false }),
        ]),
        40,
    );
});

test('penawaran: mode terbuka = sampul terbuka tanpa ritual pembukaan', () => {
    const i = { ronde: [{ status: 'closed', tersegel: 1 }], peserta: [p({ tersegel: true })], kerahasiaan: 'terbuka' as const };
    assert.equal(isSampulTerbuka(i), true);
    assert.equal(parseKerahasiaan('terbuka'), 'terbuka');
    assert.ok(!blockersOf(penawaranChecklist(i)).some((m) => m.includes('tersegel') || m.includes('Pembukaan')));
});

test('penawaran: default kerahasiaan & skema amplop dari metode', () => {
    assert.equal(defaultKerahasiaanDariMetode('tender-terbatas'), 'tersegel');
    assert.equal(defaultKerahasiaanDariMetode('penunjukan-langsung'), 'terbuka');
    assert.equal(defaultSkemaDariMetode('tender'), 'dua_file');
    assert.equal(defaultSkemaDariMetode('tender-terbatas'), 'dua_file');
    assert.equal(defaultSkemaDariMetode('penunjukan-langsung'), 'satu_file');
});
