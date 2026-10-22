import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockersOf, saranOf } from './checklist.js';
import { bcChecklist, evaluateBc, type BcInput, type BcSesiInput } from './beauty_contest.js';

/** Sesi selesai contoh (satu penyedia, hadir, skor 80, BA ada). */
const sesi = (over: Partial<BcSesiInput> = {}): BcSesiInput => ({
    id: 's1',
    vendor_id: 'v1',
    vendor_nama: 'PT A',
    status: 'selesai',
    mulai: null,
    selesai: null,
    lokasi: null,
    metode: null,
    presensi: 'hadir',
    presensi_dikirim: true,
    skor: 80,
    catatan: null,
    jumlahBa: 1,
    ...over,
});

/** Masukan contoh dengan peserta = penyedia dari sesi. */
const input = (list: BcSesiInput[], peserta = [{ vendor_id: 'v1', nama: 'PT A' }]): BcInput => ({ sesi: list, peserta });

test('bc: tanpa sesi memblokir tutup', () => {
    const b = blockersOf(bcChecklist(input([])));
    assert.ok(b.some((m) => m.includes('Jadwalkan sesi')));
});

test('bc: lengkap tanpa saran bila semua penyedia punya sesi + BA', () => {
    const list = bcChecklist(input([sesi()]));
    assert.deepEqual(blockersOf(list), []);
    assert.deepEqual(saranOf(list), []);
});

test('bc: banyak sesi aktif — sesi yang belum selesai memblokir', () => {
    const b = blockersOf(
        bcChecklist(
            input(
                [sesi(), sesi({ id: 's2', vendor_id: 'v2', vendor_nama: 'PT B', status: 'berlangsung', skor: null })],
                [
                    { vendor_id: 'v1', nama: 'PT A' },
                    { vendor_id: 'v2', nama: 'PT B' },
                ],
            ),
        ),
    );
    assert.ok(b.some((m) => m.includes('masih dijadwalkan/berlangsung')));
});

test('bc: sesi dibatalkan tidak ikut aturan (riwayat) tetapi tidak menghitung cakupan', () => {
    const list = bcChecklist(input([sesi(), sesi({ id: 's0', status: 'dibatalkan', presensi: 'menunggu', skor: null, jumlahBa: 0 })]));
    assert.deepEqual(blockersOf(list), []);
    const hanyaBatal = bcChecklist(input([sesi({ status: 'dibatalkan' })]));
    assert.ok(blockersOf(hanyaBatal).some((m) => m.includes('Jadwalkan sesi')));
    assert.ok(saranOf(hanyaBatal).some((m) => m.includes('belum dijadwalkan')));
});

test('bc: kehadiran dikirim belum diverifikasi memblokir', () => {
    const b = blockersOf(bcChecklist(input([sesi({ presensi: 'menunggu' })])));
    assert.ok(b.some((m) => m.includes('belum diverifikasi')));
});

test('bc: penyedia hadir tanpa skor memblokir; tidak hadir tidak perlu skor', () => {
    const tanpa = blockersOf(bcChecklist(input([sesi({ skor: null })])));
    assert.ok(tanpa.some((m) => m.includes('belum diberi skor')));
    const ok = blockersOf(
        bcChecklist(
            input(
                [sesi(), sesi({ id: 's2', vendor_id: 'v2', presensi: 'tidak_hadir', skor: null })],
                [
                    { vendor_id: 'v1', nama: 'PT A' },
                    { vendor_id: 'v2', nama: 'PT B' },
                ],
            ),
        ),
    );
    assert.deepEqual(ok, []);
});

test('bc: penyedia peserta tanpa sesi dan sesi tanpa BA hanya menjadi saran', () => {
    const list = bcChecklist(
        input([sesi({ jumlahBa: 0 })], [
            { vendor_id: 'v1', nama: 'PT A' },
            { vendor_id: 'v2', nama: 'PT B' },
        ]),
    );
    assert.deepEqual(blockersOf(list), []);
    assert.equal(saranOf(list).length, 2);
});

test('bc: ringkasan memuat 4 kartu dan satu baris per sesi non-batal', () => {
    const ev = evaluateBc(input([sesi(), sesi({ id: 's0', status: 'dibatalkan' })]));
    assert.equal((ev.data.kpi as unknown[]).length, 4);
    assert.equal(((ev.data.tabel as { baris: unknown[] }).baris).length, 1);
});
