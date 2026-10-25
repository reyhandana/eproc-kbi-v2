import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    CATATAN_SELISIH_KONTRAK,
    MATRIX_ALL_LIMIT,
    MATRIX_DEFAULT_LIMIT,
    kunciItem,
    median,
    normalisasiItem,
    parseHargaFilter,
    parseItemIdentity,
    persenCakupan,
    ringkasHarga,
} from './helpers.js';

describe('identitas item', () => {
    it('menggabungkan whitespace dan case tetapi membedakan satuan', () => {
        assert.equal(normalisasiItem('  LAPTOP Pro '), 'laptop pro');
        assert.equal(kunciItem(' Laptop ', ' UNIT '), 'laptop::unit');
        assert.notEqual(kunciItem('Laptop', 'unit'), kunciItem('Laptop', 'paket'));
    });

    it('menandai nama atau satuan kosong sebagai identitas tidak valid', () => {
        assert.equal(kunciItem('', 'unit'), null);
        assert.equal(kunciItem('Laptop', null), null);
        assert.throws(() => parseItemIdentity({ nama: 'Laptop', satuan: '' }), /wajib dipilih/i);
    });
});

describe('statistik harga', () => {
    it('menghitung median ganjil, genap, tunggal, dan kosong', () => {
        assert.equal(median([3, 1, 2]), 2);
        assert.equal(median([4, 1, 3, 2]), 2.5);
        assert.equal(median([7]), 7);
        assert.equal(median([]), null);
    });

    it('mengabaikan harga nol, null, dan tidak valid', () => {
        assert.deepEqual(ringkasHarga([0, null, 10, 20, 'x']), {
            jumlah: 2,
            minimum: 10,
            rata_rata: 15,
            median: 15,
            maksimum: 20,
        });
    });
});

describe('cakupan dan filter', () => {
    it('menghitung pasangan terisi dibanding pasangan muncul', () => {
        assert.equal(persenCakupan(2, 3), 66.7);
        assert.equal(persenCakupan(0, 0), null);
    });

    it('membersihkan filter dan membatasi matriks', () => {
        const normal = parseHargaFilter({ tahun: 2026, wilayah: ' Jakarta ', jenis_pengadaan_id: 'semua' });
        assert.equal(normal.tahun, 2026);
        assert.equal(normal.wilayah, 'Jakarta');
        assert.equal(normal.jenis_pengadaan_id, null);
        assert.equal(normal.matrix_limit, MATRIX_DEFAULT_LIMIT);
        const all = parseHargaFilter({ tahun: 2200, wilayah_list: [' Bali ', 'Bali'], semua: 1 }, 2025);
        assert.equal(all.tahun, 2025);
        assert.deepEqual(all.wilayah_list, ['Bali']);
        assert.equal(all.matrix_limit, MATRIX_ALL_LIMIT);
    });
});

describe('disclaimer', () => {
    it('mempertahankan kalimat wajib persis', () => {
        assert.equal(CATATAN_SELISIH_KONTRAK, 'Selisih terhadap harga kontrak belum merupakan penghematan yang sudah terealisasi.');
    });
});
