import assert from 'node:assert/strict';
import test from 'node:test';
import { bisaBatal, bisaRekomendasi, bisaTetapkan, buildDasarRanking, parseBatal, parseTetapkan } from './eprocPenetapanHelpers.js';

test('aturan status: rekomendasi, tetapkan, batal', () => {
    for (const s of ['draft', 'direkomendasikan', 'pending_approval', 'dibatalkan']) assert.equal(bisaRekomendasi(s), true);
    assert.equal(bisaRekomendasi('ditetapkan'), false);
    assert.equal(bisaRekomendasi(undefined), true);
    assert.equal(bisaTetapkan('direkomendasikan'), true);
    assert.equal(bisaTetapkan('draft'), false);
    assert.equal(bisaTetapkan('ditetapkan'), false);
    assert.equal(bisaBatal('ditetapkan'), true);
    assert.equal(bisaBatal('direkomendasikan'), false);
});

test('buildDasarRanking: salin ranking tanpa hitung ulang', () => {
    const d = buildDasarRanking([{ evaluasi_hasil_id: 'h1', vendor_id: 'v1', vendor_nama: 'A', evaluasi_hasil_rank: 1, evaluasi_hasil_nilai_akhir: '82.5000' }], 'p1', '2026-10-06T00:00:00.000Z') as { source: string; ranking: { nilai_akhir: number | null }[] };
    assert.equal(d.source, 'evaluasi_hasil');
    assert.equal(d.ranking[0]!.nilai_akhir, 82.5);
});

test('parseTetapkan: nomor, tanggal valid, berkas, dan penetap wajib', () => {
    const ok = { spp_nomor: ' SPP/001 ', spp_tanggal: '2026-10-06T08:00:00Z', spp_url: '/storage/x.pdf', penetap_nama: ' Budi ', penetap_jabatan: ' Kepala ', penetapan_catatan: '' };
    const d = parseTetapkan(ok);
    assert.equal(d.spp_nomor, 'SPP/001');
    assert.equal(d.penetap_nama, 'Budi');
    assert.equal(d.penetap_jabatan, 'Kepala');
    assert.equal(d.penetapan_catatan, null);
    assert.throws(() => parseTetapkan({ ...ok, spp_nomor: '' }));
    assert.throws(() => parseTetapkan({ ...ok, spp_tanggal: 'bukan tanggal' }));
    assert.throws(() => parseTetapkan({ ...ok, spp_tanggal: '' }));
    assert.throws(() => parseTetapkan({ ...ok, spp_url: '' }));
    assert.throws(() => parseTetapkan({ ...ok, penetap_nama: ' ' }));
});

test('parseBatal: alasan wajib', () => {
    assert.equal(parseBatal({ alasan: ' Salah vendor ' }), 'Salah vendor');
    assert.throws(() => parseBatal({ alasan: ' ' }));
    assert.throws(() => parseBatal({}));
});
