import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    alokasiStatus,
    assertAlokasiWithinSisa,
    assertProcReqCancellable,
    assertProcReqDeletable,
    assertProcReqEditable,
    assertProcReqPublishable,
    assertProcReqSubmittable,
    canTransition,
    formatProcReqNomor,
    missingForSubmit,
    parsePola,
    parsePublishMode,
    resolveProcReqSort,
    sisaQty,
    validateSumberByPola,
} from './eprocProcReqHelpers.js';

describe('status & transisi', () => {
    it('edit user: draft/revisi/disetujui; published terkunci; ajukan/hapus/batal', () => {
        for (const s of ['draft', 'dikembalikan', 'disetujui']) {
            assert.doesNotThrow(() => assertProcReqEditable(s));
        }
        for (const s of ['draft', 'dikembalikan']) {
            assert.doesNotThrow(() => assertProcReqSubmittable(s));
        }
        for (const s of ['pending', 'ditolak', 'dibatalkan', 'published', 'berjalan']) {
            assert.throws(() => assertProcReqEditable(s));
        }
        assert.doesNotThrow(() => assertProcReqDeletable('ditolak'));
        assert.throws(() => assertProcReqDeletable('disetujui'));
        assert.doesNotThrow(() => assertProcReqCancellable('disetujui'));
        assert.throws(() => assertProcReqCancellable('pending'));
        assert.doesNotThrow(() => assertProcReqPublishable('disetujui'));
        assert.throws(() => assertProcReqPublishable('draft'));
        assert.equal(parsePublishMode('langsung'), 'langsung');
        assert.equal(parsePublishMode('terjadwal'), 'terjadwal');
        assert.throws(() => parsePublishMode('besok'));
    });
    it('matriks transisi', () => {
        assert.equal(canTransition('draft', 'pending'), true);
        assert.equal(canTransition('pending', 'published'), true);
        assert.equal(canTransition('pending', 'disetujui'), true);
        assert.equal(canTransition('pending', 'dikembalikan'), true);
        assert.equal(canTransition('dikembalikan', 'pending'), true);
        assert.equal(canTransition('disetujui', 'dibatalkan'), true);
        assert.equal(canTransition('draft', 'disetujui'), false);
        assert.equal(canTransition('ditolak', 'pending'), false);
        assert.equal(canTransition('disetujui', 'published'), true);
        assert.equal(canTransition('published', 'berjalan'), true);
        assert.equal(canTransition('draft', 'published'), false);
    });
});

describe('nomor, pola, sort', () => {
    it('format nomor & pola & sort whitelist', () => {
        assert.equal(formatProcReqNomor(2026, 7), 'PRQ-2026-0007');
        assert.equal(parsePola('KONSOLIDASI'), 'konsolidasi');
        assert.equal(parsePola('rup_langsung'), 'pr_langsung');
        assert.throws(() => parsePola('lain'));
        assert.deepEqual(resolveProcReqSort('hps', 'desc', true), { column: 'p.paket_hps', dir: 'desc' });
        assert.equal(resolveProcReqSort('hps; drop', 'asc', true), null);
        assert.equal(resolveProcReqSort('metode', 'asc', false), null);
    });
});

describe('sumber alokasi per pola', () => {
    const pr = (id: string, req: string, qty = 1) => ({ request_lingkup_item_id: id, request_id: req, qty_alokasi: qty });
    it('pr_langsung: tepat satu PR; legacy satu RUP hanya untuk data lama', () => {
        assert.deepEqual(validateSumberByPola('pr_langsung', [pr('i1', 'a'), pr('i2', 'a')]), { prCount: 1, rupCount: 0 });
        assert.deepEqual(validateSumberByPola('pr_langsung', [{ plan_item_id: 'r1', qty_alokasi: 1 }]), { prCount: 0, rupCount: 1 });
        assert.throws(() => validateSumberByPola('pr_langsung', [pr('i1', 'a'), pr('i2', 'b')]));
        assert.throws(() =>
            validateSumberByPola('pr_langsung', [{ plan_item_id: 'r1', qty_alokasi: 1 }, { plan_item_id: 'r2', qty_alokasi: 1 }]),
        );
    });
    it('konsolidasi: ≥2 PR berbeda', () => {
        assert.doesNotThrow(() => validateSumberByPola('konsolidasi', [pr('i1', 'a'), pr('i2', 'b')]));
        assert.throws(() => validateSumberByPola('konsolidasi', [pr('i1', 'a'), pr('i2', 'a')]));
    });
    it('pemecahan: tepat satu PR', () => {
        assert.doesNotThrow(() => validateSumberByPola('pemecahan', [pr('i1', 'a'), pr('i2', 'a')]));
        assert.throws(() => validateSumberByPola('pemecahan', [pr('i1', 'a'), pr('i2', 'b')]));
    });
    it('sumber kosong, ganda referensi, qty ≤ 0 ditolak', () => {
        assert.throws(() => validateSumberByPola('pemecahan', []));
        assert.throws(() => validateSumberByPola('pemecahan', [{ request_lingkup_item_id: 'i', plan_item_id: 'r', request_id: 'a', qty_alokasi: 1 }]));
        assert.throws(() => validateSumberByPola('pemecahan', [pr('i1', 'a', 0)]));
    });
});

describe('alokasi qty', () => {
    it('sisa, batas, dan status turunan', () => {
        assert.equal(sisaQty(10, 4), 6);
        assert.equal(sisaQty(10, 12), 0);
        assert.doesNotThrow(() => assertAlokasiWithinSisa(6, 6));
        assert.throws(() => assertAlokasiWithinSisa(6.1, 6));
        assert.equal(alokasiStatus(10, 0), 'belum');
        assert.equal(alokasiStatus(10, 4), 'sebagian');
        assert.equal(alokasiStatus(10, 10), 'penuh');
    });
});

describe('kelengkapan ajuan', () => {
    it('daftar kekurangan', () => {
        const ok = { judul: 'A', metodeId: 'm', itemCount: 1, hps: 100, jumlahVendor: 0, jumlahTahap: 0 };
        assert.deepEqual(missingForSubmit(ok), []);
        assert.deepEqual(missingForSubmit({ ...ok, judul: '', metodeId: null, itemCount: 0, hps: 0 }), ['judul', 'metode pengadaan', 'minimal satu item', 'HPS lebih dari nol']);
        assert.deepEqual(missingForSubmit({ ...ok, jumlahVendor: 2 }), ['jadwal tahapan (ada penyedia diundang)']);
    });
});
