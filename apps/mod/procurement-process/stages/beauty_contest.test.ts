import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockersOf, saranOf } from './checklist.js';
import { bcChecklist, evaluateBc, type BcInput } from './beauty_contest.js';

/** Peserta contoh. */
const peserta = (over: Partial<BcInput['peserta'][number]> = {}) => ({
    vendor_id: 'v1',
    nama: 'PT A',
    presensi: 'hadir',
    presensi_dikirim: true,
    skor: 80,
    catatan: null,
    ...over,
});

/** Sesi selesai contoh. */
const sesi = (status = 'selesai') => ({ status, mulai: null, selesai: null, lokasi: null, metode: null });

test('bc: tanpa sesi memblokir tutup', () => {
    const b = blockersOf(bcChecklist({ sesi: null, peserta: [], jumlahBa: 0 }));
    assert.ok(b.some((m) => m.includes('Jadwalkan sesi')));
});

test('bc: lengkap hanya menyisakan saran BA', () => {
    const list = bcChecklist({ sesi: sesi(), peserta: [peserta()], jumlahBa: 0 });
    assert.deepEqual(blockersOf(list), []);
    assert.equal(saranOf(list).length, 1);
});

test('bc: kehadiran dikirim belum diverifikasi memblokir', () => {
    const b = blockersOf(bcChecklist({ sesi: sesi(), peserta: [peserta({ presensi: 'menunggu' })], jumlahBa: 1 }));
    assert.ok(b.some((m) => m.includes('belum diverifikasi')));
});

test('bc: penyedia hadir tanpa skor memblokir; tidak hadir tidak perlu skor', () => {
    const tanpa = blockersOf(bcChecklist({ sesi: sesi(), peserta: [peserta({ skor: null })], jumlahBa: 1 }));
    assert.ok(tanpa.some((m) => m.includes('belum diberi skor')));
    const ok = blockersOf(
        bcChecklist({ sesi: sesi(), peserta: [peserta(), peserta({ vendor_id: 'v2', presensi: 'tidak_hadir', skor: null })], jumlahBa: 1 }),
    );
    assert.deepEqual(ok, []);
});

test('bc: sesi belum selesai memblokir', () => {
    const b = blockersOf(bcChecklist({ sesi: sesi('berlangsung'), peserta: [peserta()], jumlahBa: 1 }));
    assert.ok(b.some((m) => m.includes('selesai')));
});

test('bc: ringkasan memuat 4 kartu dan baris peserta', () => {
    const ev = evaluateBc({ sesi: sesi(), peserta: [peserta()], jumlahBa: 1 });
    assert.equal((ev.data.kpi as unknown[]).length, 4);
    assert.equal(((ev.data.tabel as { baris: unknown[] }).baris).length, 1);
});
