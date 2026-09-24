import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    buildStageActionId,
    canSkipOptionalTahap,
    PAKET_MSG,
    isEvaluasiMetodeLocked,
    materializePaketTahapRows,
    resolveEvaluasiMetodeId,
    resolvePaketMetodeId,
    resolveNextPendingTahap,
    shouldMarkPaketSelesai,
} from './helpers.js';

const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';

describe('resolvePaketMetodeId', () => {
    it('payload Tim Pengadaan mengalahkan request unit', () => {
        assert.equal(resolvePaketMetodeId(UUID_A, UUID_B), UUID_A);
        assert.equal(resolvePaketMetodeId(null, UUID_B), UUID_B);
    });

    it('menolak bila keduanya kosong', () => {
        assert.throws(
            () => resolvePaketMetodeId(null, ''),
            (err: Error) => err.message.includes(PAKET_MSG.METODE_REQUIRED),
        );
    });
});

describe('resolveEvaluasiMetodeId', () => {
    it('prioritas metode → jenis → payload', () => {
        assert.equal(
            resolveEvaluasiMetodeId({
                metodeEvaluasiMetodeId: 'm1',
                jenisEvaluasiMetodeId: 'j1',
                payloadEvaluasiMetodeId: 'p1',
            }),
            'm1',
        );
        assert.equal(
            resolveEvaluasiMetodeId({
                metodeEvaluasiMetodeId: null,
                jenisEvaluasiMetodeId: 'j1',
                payloadEvaluasiMetodeId: 'p1',
            }),
            'j1',
        );
        assert.equal(
            resolveEvaluasiMetodeId({
                metodeEvaluasiMetodeId: '',
                jenisEvaluasiMetodeId: null,
                payloadEvaluasiMetodeId: 'p1',
            }),
            'p1',
        );
        assert.equal(resolveEvaluasiMetodeId({}), null);
    });
});

describe('materializePaketTahapRows', () => {
    it('mengurutkan menurut metode_tahap_urutan', () => {
        const rows = materializePaketTahapRows([
            { tahap_id: 'b', metode_tahap_urutan: 2, metode_tahap_wajib: false },
            { tahap_id: 'a', metode_tahap_urutan: 1, metode_tahap_wajib: true },
        ]);
        assert.equal(rows.length, 2);
        assert.equal(rows[0].tahap_id, 'a');
        assert.equal(rows[0].paket_tahap_urutan, 1);
        assert.equal(rows[0].metode_tahap_wajib, true);
        assert.equal(rows[1].metode_tahap_wajib, false);
    });

    it('mengabaikan tahap yang bukan default', () => {
        const rows = materializePaketTahapRows([
            { tahap_id: 'a', metode_tahap_urutan: 1, metode_tahap_default: true },
            { tahap_id: 'b', metode_tahap_urutan: 2, metode_tahap_default: false },
            { tahap_id: 'c', metode_tahap_urutan: 3 },
        ]);
        assert.equal(rows.length, 2);
        assert.equal(rows[0].tahap_id, 'a');
        assert.equal(rows[1].tahap_id, 'c');
    });
});

describe('buildStageActionId', () => {
    it('membentuk stage_{kode}_{action}', () => {
        assert.equal(buildStageActionId('e_bidding', 'open'), 'stage_e_bidding_open');
        assert.equal(
            buildStageActionId('penetapan_pemenang', 'close'),
            'stage_penetapan_pemenang_close',
        );
    });
});

describe('canSkipOptionalTahap', () => {
    it('izinkan skip opsional pending', () => {
        const r = canSkipOptionalTahap({
            metodeTahapWajib: false,
            status: 'pending',
            skip: true,
        });
        assert.equal(r.ok, true);
    });

    it('tolak skip wajib / non-pending / tanpa flag', () => {
        assert.equal(
            canSkipOptionalTahap({ metodeTahapWajib: true, status: 'pending', skip: true }).ok,
            false,
        );
        assert.equal(
            canSkipOptionalTahap({ metodeTahapWajib: false, status: 'ongoing', skip: true }).ok,
            false,
        );
        assert.equal(
            canSkipOptionalTahap({ metodeTahapWajib: false, status: 'pending', skip: false }).ok,
            false,
        );
        assert.equal(
            canSkipOptionalTahap({ metodeTahapWajib: true, status: 'pending', skip: true }).reason,
            PAKET_MSG.STAGE_SKIP_NOT_OPTIONAL,
        );
    });
});

describe('resolveNextPendingTahap / shouldMarkPaketSelesai', () => {
    it('mengembalikan pending berikutnya tanpa auto-open', () => {
        const next = resolveNextPendingTahap([
            { paket_tahap_status: 'closed', metode_tahap_wajib: true, paket_tahap_urutan: 1 },
            {
                paket_tahap_status: 'pending',
                metode_tahap_wajib: true,
                paket_tahap_urutan: 3,
                tahap_kode: 'e_bidding',
            },
            { paket_tahap_status: 'pending', metode_tahap_wajib: false, paket_tahap_urutan: 2 },
        ]);
        assert.equal(next?.paket_tahap_urutan, 2);
    });

    it('selesai hanya jika wajib closed dan opsional tidak menggantung', () => {
        assert.equal(
            shouldMarkPaketSelesai([
                { paket_tahap_status: 'closed', metode_tahap_wajib: true },
                { paket_tahap_status: 'skipped', metode_tahap_wajib: false },
            ]),
            true,
        );
        assert.equal(
            shouldMarkPaketSelesai([
                { paket_tahap_status: 'closed', metode_tahap_wajib: true },
                { paket_tahap_status: 'pending', metode_tahap_wajib: false },
            ]),
            false,
        );
        assert.equal(
            shouldMarkPaketSelesai([
                { paket_tahap_status: 'ongoing', metode_tahap_wajib: true },
            ]),
            false,
        );
    });
});

describe('isEvaluasiMetodeLocked', () => {
    it('kunci pada status evaluasi/selesai atau tahap evaluasi ongoing/closed', () => {
        assert.equal(
            isEvaluasiMetodeLocked({ paketStatus: 'evaluasi', hasEvaluasiTahapOngoingOrClosed: false }),
            true,
        );
        assert.equal(
            isEvaluasiMetodeLocked({ paketStatus: 'berjalan', hasEvaluasiTahapOngoingOrClosed: true }),
            true,
        );
        assert.equal(
            isEvaluasiMetodeLocked({ paketStatus: 'draft', hasEvaluasiTahapOngoingOrClosed: false }),
            false,
        );
    });
});
