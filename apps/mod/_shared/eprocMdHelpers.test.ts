import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertBobotRange,
    assertDefaultProfilJikaDiisi,
    assertHargaOtomatisBukanSkorManual,
    assertProfilBolehJadiDefault,
    assertTotalBobotSkor,
    MD_TABLE,
    mergeKomponenForSave,
    parseModuleIds,
    parseOptionalBobot,
    profilBolehDitawarkanSebagaiDefault,
    unwrapList,
    type KomponenDraft,
} from './eprocMdHelpers.js';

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

describe('MD_TABLE', () => {
    it('memetakan nama tabel master md_*', () => {
        assert.equal(MD_TABLE.metode, 'md_metode');
        assert.equal(MD_TABLE.tahapModule, 'md_tahap_module');
    });
});

describe('parseModuleIds', () => {
    it('mengembalikan array unik dari array atau teks koma', () => {
        assert.deepEqual(parseModuleIds(['paket', ' usulan ', 'paket']), ['paket', 'usulan']);
        assert.deepEqual(parseModuleIds('paket,usulan, paket'), ['paket', 'usulan']);
        assert.deepEqual(parseModuleIds('{paket,usulan}'), ['paket', 'usulan']);
        assert.deepEqual(parseModuleIds(null), []);
    });
});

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

describe('assertDefaultProfilJikaDiisi (simpan metode/jenis)', () => {
    it('menolak profil nonaktif bila evaluasi_metode_id diisi saat simpan metode', () => {
        assert.throws(
            () => assertDefaultProfilJikaDiisi('11111111-1111-4111-8111-111111111111', 'nonaktif'),
            /ERR_VALIDATE_422:.*nonaktif|default/i,
        );
    });

    it('menerima profil aktif bila evaluasi_metode_id diisi', () => {
        assert.doesNotThrow(() =>
            assertDefaultProfilJikaDiisi('11111111-1111-4111-8111-111111111111', 'aktif'),
        );
    });

    it('tidak menolak status nonaktif bila profil default dikosongkan', () => {
        assert.doesNotThrow(() => assertDefaultProfilJikaDiisi(null, 'nonaktif'));
    });

    it('tidak menawarkan profil nonaktif di Select default', () => {
        assert.equal(profilBolehDitawarkanSebagaiDefault('nonaktif'), false);
        assert.equal(profilBolehDitawarkanSebagaiDefault('aktif'), true);
        assert.equal(profilBolehDitawarkanSebagaiDefault('draft'), true);
    });
});

describe('assertBobotRange / parseOptionalBobot', () => {
    it('menolak bobot di luar 0–100', () => {
        assert.throws(() => assertBobotRange(-1), /ERR_VALIDATE_422:.*0 dan 100/);
        assert.throws(() => assertBobotRange(101), /ERR_VALIDATE_422:.*0 dan 100/);
        assert.throws(() => parseOptionalBobot(150), /ERR_VALIDATE_422:.*0 dan 100/);
        assert.throws(() => parseOptionalBobot(-0.01), /ERR_VALIDATE_422:.*0 dan 100/);
    });

    it('menerima bobot 0, 100, nilai di antara, atau kosong', () => {
        assert.doesNotThrow(() => assertBobotRange(0));
        assert.doesNotThrow(() => assertBobotRange(100));
        assert.doesNotThrow(() => assertBobotRange(55.5));
        assert.doesNotThrow(() => assertBobotRange(null));
        assert.equal(parseOptionalBobot(null), null);
        assert.equal(parseOptionalBobot(''), null);
        assert.equal(parseOptionalBobot(40), 40);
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
