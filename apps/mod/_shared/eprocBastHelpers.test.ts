import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    bastJenisLabel,
    bastStatusLabel,
    bastStatusSeverity,
    canDecideBast,
    canSubmitBast,
    resolveBastJenis,
    resolveBastJenisFilter,
    resolveBastLingkup,
    resolveBastSort,
    resolveBastStatusFilter,
    shouldCompleteContractOnApprove,
} from './eprocBastHelpers.js';

describe('canSubmitBast / canDecideBast', () => {
    it('mengizinkan ajukan dari draf atau ditolak, dan keputusan hanya saat diajukan', () => {
        assert.equal(canSubmitBast('draft'), true);
        assert.equal(canSubmitBast('rejected'), true);
        assert.equal(canSubmitBast(null), true);
        assert.equal(canSubmitBast('submitted'), false);
        assert.equal(canSubmitBast('approved'), false);
        assert.equal(canDecideBast('submitted'), true);
        assert.equal(canDecideBast('draft'), false);
        assert.equal(canDecideBast('approved'), false);
        assert.equal(canDecideBast('rejected'), false);
    });
});

describe('resolveBastJenis', () => {
    it('mengosongkan menjadi penutupan agar baris lama tetap closure', () => {
        assert.equal(resolveBastJenis(null), 'closure');
        assert.equal(resolveBastJenis(''), 'closure');
        assert.equal(resolveBastJenis('  '), 'closure');
        assert.equal(resolveBastJenis('closure'), 'closure');
        assert.equal(resolveBastJenis('execution'), 'execution');
    });

    it('menolak jenis yang tidak dikenal', () => {
        assert.throws(() => resolveBastJenis('final'), /ERR_VALIDATE_422/);
    });
});

describe('resolveBastLingkup', () => {
    it('menerima lingkup yang diizinkan dan kosong menjadi null', () => {
        assert.equal(resolveBastLingkup(null), null);
        assert.equal(resolveBastLingkup(''), null);
        assert.equal(resolveBastLingkup('partial'), 'partial');
        assert.equal(resolveBastLingkup('final'), 'final');
        assert.equal(resolveBastLingkup('FHO'), 'fho');
    });

    it('menolak lingkup di luar daftar', () => {
        assert.throws(() => resolveBastLingkup('penuh'), /ERR_VALIDATE_422/);
    });
});

describe('filter daftar', () => {
    it('status kosong berarti semua, jenis kosong berarti semua', () => {
        assert.equal(resolveBastStatusFilter(''), null);
        assert.equal(resolveBastStatusFilter('semua'), null);
        assert.equal(resolveBastStatusFilter('submitted'), 'submitted');
        assert.equal(resolveBastStatusFilter('aneh'), null);
        assert.equal(resolveBastJenisFilter(''), null);
        assert.equal(resolveBastJenisFilter('execution'), 'execution');
    });

    it('jenis filter yang tidak dikenal ditolak', () => {
        assert.throws(() => resolveBastJenisFilter('campuran'), /ERR_VALIDATE_422/);
    });
});

describe('shouldCompleteContractOnApprove', () => {
    it('hanya penutupan yang menyelesaikan kontrak', () => {
        assert.equal(shouldCompleteContractOnApprove('closure'), true);
        assert.equal(shouldCompleteContractOnApprove(null), true);
        assert.equal(shouldCompleteContractOnApprove(''), true);
        assert.equal(shouldCompleteContractOnApprove('execution'), false);
    });
});

describe('label dan urutan', () => {
    it('memetakan label dan severity', () => {
        assert.equal(bastStatusLabel('submitted'), 'Diajukan');
        assert.equal(bastStatusLabel(''), '');
        assert.equal(bastJenisLabel('execution'), 'Pelaksanaan');
        assert.equal(bastJenisLabel(null), 'Penutupan');
        assert.equal(bastStatusSeverity('approved'), 'success');
        assert.equal(bastStatusSeverity('draft'), 'secondary');
    });

    it('whitelist urutan jatuh ke waktu buat bila kolom asing', () => {
        assert.deepEqual(resolveBastSort('bast_nomor', 'asc'), {
            column: 'b.bast_nomor',
            dir: 'asc',
        });
        assert.deepEqual(resolveBastSort('drop_table', 'desc'), {
            column: 'b.created_at',
            dir: 'desc',
        });
        assert.deepEqual(resolveBastSort('bast_status', 'ASC'), {
            column: 'b.bast_status',
            dir: 'asc',
        });
    });
});
