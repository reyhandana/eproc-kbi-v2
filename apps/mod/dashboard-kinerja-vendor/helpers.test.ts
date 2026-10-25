import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    daftarPerhatian,
    daftarTeratas,
    donutPredikat,
    halaman,
    indikatorTerendah,
    insightKinerja,
    parseKinerjaFilter,
    persen,
    petakanVendor,
    predikatSkor,
    predikatTerbanyak,
    resolveKinerjaScope,
    saringPredikat,
    seriBulan,
    seriJenis,
    susunKartu,
    teksAntrean,
    urutkanPeringkat,
    type PeringkatVendor,
} from './helpers.js';

/** Baris peringkat kecil untuk uji saring dan urut. */
function baris(nama: string, skor: number, jumlah = 1): PeringkatVendor {
    const mapped = petakanVendor({ vendor_id: nama, nama, kode: nama.slice(0, 3), skor, jumlah, jumlah_kontrak: 1 });
    if (!mapped) throw new Error('baris uji tidak valid');
    return mapped;
}

describe('predikatSkor', () => {
    it('memetakan batas 81, 71, 61, dan 0', () => {
        assert.equal(predikatSkor(81), 'Sangat Baik');
        assert.equal(predikatSkor(80.9), 'Baik');
        assert.equal(predikatSkor(71), 'Baik');
        assert.equal(predikatSkor(70.9), 'Cukup');
        assert.equal(predikatSkor(61), 'Cukup');
        assert.equal(predikatSkor(60.9), 'Perlu Perbaikan');
        assert.equal(predikatSkor(0), 'Perlu Perbaikan');
        assert.equal(predikatSkor(null), null);
        assert.equal(predikatSkor(101), null);
        assert.equal(predikatSkor(-1), null);
    });
});

describe('parseKinerjaFilter', () => {
    it('membuang predikat, jenis, dan urutan yang tidak dikenal', () => {
        const result = parseKinerjaFilter({
            tahun: '2026',
            predikat: 'Istimewa',
            jenis: 'final',
            q: '  rejeki  ',
            page: 0,
            limit: 500,
            sort_field: 'rahasia',
            sort_order: 'asc',
        });
        assert.equal(result.tahun, 2026);
        assert.equal(result.predikat, null);
        assert.equal(result.jenis, 'final');
        assert.equal(result.q, 'rejeki');
        assert.equal(result.page, 1);
        assert.equal(result.limit, 100);
        assert.equal(result.sort_field, 'skor');
        assert.equal(result.sort_order, 'asc');
    });
});

describe('resolveKinerjaScope', () => {
    it('memberi tenant bila ada grup portofolio, termasuk saat pengguna juga PIC', () => {
        assert.equal(resolveKinerjaScope(['contract-owner', 'tim-pengadaan']).kind, 'tenant');
        assert.equal(resolveKinerjaScope(['Penilai-Vendor']).kind, 'tenant');
    });

    it('membatasi PIC dan mengosongkan peran lain', () => {
        const pic = resolveKinerjaScope(['contract-owner']);
        assert.equal(pic.kind, 'pic');
        assert.equal(pic.empty, false);
        assert.match(pic.note, /kontrak yang Anda tangani/);
        const kosong = resolveKinerjaScope(['vendor']);
        assert.equal(kosong.empty, true);
        assert.match(kosong.message, /administrator/);
    });
});

describe('susunKartu', () => {
    it('menghitung predikat, rata-rata, dan persen tanpa memaksa nol', () => {
        const rows = [baris('A', 90, 2), baris('B', 75, 1), baris('C', 50, 3)];
        const kartu = susunKartu(rows, { draft: 1, proses: 2, disetujui: 0 });
        assert.equal(kartu.penyedia_dinilai, 3);
        assert.equal(kartu.sangat_baik, 1);
        assert.equal(kartu.baik, 1);
        assert.equal(kartu.perlu_perbaikan, 1);
        assert.equal(kartu.penilaian_final, 6);
        assert.equal(kartu.belum_final, 3);
        assert.equal(kartu.rata_skor, 71.7);
        assert.equal(kartu.persen.sangat_baik, 33.3);
        assert.equal(persen(1, 0), null);
        assert.equal(predikatTerbanyak(susunKartu([], { draft: 0, proses: 0, disetujui: 0 })), null);
    });

    it('saat seri memilih predikat yang lebih tinggi', () => {
        const kartu = susunKartu([baris('A', 90), baris('B', 50)], { draft: 0, proses: 0, disetujui: 0 });
        assert.equal(predikatTerbanyak(kartu), 'Sangat Baik');
    });
});

describe('peringkat', () => {
    it('menyaring, mengurutkan, dan memotong halaman', () => {
        const rows = [baris('Cahaya', 62), baris('Abadi', 88), baris('Bina', 88)];
        assert.deepEqual(saringPredikat(rows, 'Sangat Baik').map((row) => row.nama), ['Abadi', 'Bina']);
        assert.deepEqual(urutkanPeringkat(rows, 'nama', 'asc').map((row) => row.nama), ['Abadi', 'Bina', 'Cahaya']);
        assert.deepEqual(daftarTeratas(rows, 2).map((row) => row.nama), ['Abadi', 'Bina']);
        assert.deepEqual(daftarPerhatian(rows, 1).map((row) => row.nama), ['Cahaya']);
        assert.equal(halaman(rows, 2, 2).length, 1);
        assert.equal(petakanVendor({ vendor_id: '', skor: 10 }), null);
    });
});

describe('chart dan insight', () => {
    it('menjaga dua belas bulan dan tiga jenis', () => {
        assert.equal(seriBulan([1]).length, 12);
        assert.equal(seriBulan([1])[0].label, 'Jan');
        assert.deepEqual(seriJenis({ final: 2 }).labels, ['Tonggak', 'Berkala', 'Akhir kontrak']);
        assert.deepEqual(seriJenis({ final: 2 }).series, [0, 0, 2]);
        assert.equal(indikatorTerendah(['Mutu', 'Waktu'], [80, 61])?.nama, 'Waktu');
        assert.equal(teksAntrean({ draft: 1, proses: 0, disetujui: 2 }), '1 draf · 2 disetujui');
    });

    it('menyusun insight kosong dan insight populasi', () => {
        assert.match(insightKinerja({ penyedia: 0, rata: null, sangatBaik: 0, belumFinal: 4, indikatorTerendah: null })[1], /belum dikunci/);
        const penuh = insightKinerja({
            penyedia: 4,
            rata: 80,
            sangatBaik: 1,
            belumFinal: 0,
            indikatorTerendah: { nama: 'Waktu', nilai: 61 },
        });
        assert.equal(penuh.length, 3);
        assert.match(penuh[0], /Sangat Baik/);
        assert.match(penuh[2], /Waktu/);
        const kartu = susunKartu([baris('A', 90)], { draft: 0, proses: 0, disetujui: 0 });
        assert.deepEqual(donutPredikat(kartu).series, [1, 0, 0, 0]);
    });
});
