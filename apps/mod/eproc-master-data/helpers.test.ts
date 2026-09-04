import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertHargaOtomatisBukanSkorManual,
    assertProfilBolehJadiDefault,
    assertTotalBobotSkor,
    mergeKomponenForSave,
    unwrapList,
    type KomponenDraft,
} from './helpers.js';

/** Komponen skor dengan bobot. */
function skor(bobot: number, id = 'a'): KomponenDraft {
    return {
        evaluasi_metode_komponen_id: id,
        evaluasi_metode_komponen_tipe: 'skor',
        evaluasi_metode_komponen_sumber: 'manual',
        evaluasi_metode_komponen_bobot: bobot,
    };
}

/** Komponen pass/fail (tidak masuk jumlah bobot). */
function passFail(id = 'pf'): KomponenDraft {
    return {
        evaluasi_metode_komponen_id: id,
        evaluasi_metode_komponen_tipe: 'pass_fail',
        evaluasi_metode_komponen_sumber: 'manual',
        evaluasi_metode_komponen_bobot: null,
    };
}

describe('assertHargaOtomatisBukanSkorManual', () => {
    it('menolak harga_otomatis dengan tipe pass_fail', () => {
        assert.throws(
            () =>
                assertHargaOtomatisBukanSkorManual({
                    evaluasi_metode_komponen_tipe: 'pass_fail',
                    evaluasi_metode_komponen_sumber: 'harga_otomatis',
                    evaluasi_metode_komponen_bobot: 40,
                }),
            /ERR_VALIDATE_422:.*skor/,
        );
    });

    it('menerima harga_otomatis bertipe skor', () => {
        assert.doesNotThrow(() =>
            assertHargaOtomatisBukanSkorManual({
                evaluasi_metode_komponen_tipe: 'skor',
                evaluasi_metode_komponen_sumber: 'harga_otomatis',
                evaluasi_metode_komponen_bobot: 40,
            }),
        );
    });

    it('menerima sumber manual bertipe pass_fail', () => {
        assert.doesNotThrow(() =>
            assertHargaOtomatisBukanSkorManual({
                evaluasi_metode_komponen_tipe: 'pass_fail',
                evaluasi_metode_komponen_sumber: 'manual',
                evaluasi_metode_komponen_bobot: null,
            }),
        );
    });
});

describe('assertTotalBobotSkor', () => {
    it('menerima total bobot skor tepat 100', () => {
        assert.doesNotThrow(() => assertTotalBobotSkor([skor(60, 't'), skor(40, 'h')]));
    });

    it('menolak total bobot skor bukan 100', () => {
        assert.throws(
            () => assertTotalBobotSkor([skor(70, 't'), skor(20, 'h')]),
            /ERR_VALIDATE_422:.*100/,
        );
    });

    it('mengabaikan komponen pass_fail saat menjumlahkan', () => {
        assert.doesNotThrow(() => assertTotalBobotSkor([skor(100, 't'), passFail()]));
    });

    it('tidak memaksa 100 bila tidak ada komponen skor', () => {
        assert.doesNotThrow(() => assertTotalBobotSkor([passFail('a'), passFail('b')]));
        assert.doesNotThrow(() => assertTotalBobotSkor([]));
    });
});

describe('mergeKomponenForSave', () => {
    it('menyisipkan baris baru ke daftar existing', () => {
        const merged = mergeKomponenForSave([skor(60, 't')], {
            kind: 'insert',
            row: skor(40, 'h'),
        });
        assert.equal(merged.length, 2);
        assertTotalBobotSkor(merged);
    });

    it('mengganti baris yang di-update berdasarkan id', () => {
        const merged = mergeKomponenForSave([skor(60, 't'), skor(40, 'h')], {
            kind: 'update',
            row: skor(40, 't'),
        });
        assert.equal(merged.length, 2);
        const teknis = merged.find((r) => r.evaluasi_metode_komponen_id === 't');
        assert.equal(teknis?.evaluasi_metode_komponen_bobot, 40);
    });

    it('menghapus baris dari daftar', () => {
        const merged = mergeKomponenForSave([skor(100, 't'), passFail()], {
            kind: 'delete',
            row: passFail(),
        });
        assert.equal(merged.length, 1);
        assertTotalBobotSkor(merged);
    });
});

describe('assertProfilBolehJadiDefault', () => {
    it('menolak profil nonaktif sebagai default baru', () => {
        assert.throws(
            () => assertProfilBolehJadiDefault('nonaktif'),
            /ERR_VALIDATE_422:.*nonaktif|default/i,
        );
    });

    it('menerima profil aktif atau draft sebagai default', () => {
        assert.doesNotThrow(() => assertProfilBolehJadiDefault('aktif'));
        assert.doesNotThrow(() => assertProfilBolehJadiDefault('draft'));
    });
});

describe('unwrapList', () => {
    it('mengembalikan array langsung', () => {
        const rows = [{ a: 1 }];
        assert.deepEqual(unwrapList(rows), rows);
    });

    it('membuka pembungkus result legacy', () => {
        assert.deepEqual(unwrapList({ result: [{ a: 1 }] }), [{ a: 1 }]);
    });

    it('mengembalikan array kosong bila bukan list', () => {
        assert.deepEqual(unwrapList(null), []);
        assert.deepEqual(unwrapList(undefined), []);
    });
});
