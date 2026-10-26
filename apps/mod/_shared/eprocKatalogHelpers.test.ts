import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    canBuyerDecidePenawaran,
    canCancelKontrak,
    canCancelPenawaran,
    canCompleteKontrak,
    canManageKontrakDokumen,
    canVendorRespondPenawaran,
    formatKatalogPenawaranKode,
    resolveKatalogKontrakSort,
    resolveKatalogPenawaranSort,
} from './eprocKatalogHelpers.js';

describe('eprocKatalogHelpers penawaran', () => {
    it('formatKatalogPenawaranKode pads sequence', () => {
        assert.equal(formatKatalogPenawaranKode(2026, 3), 'RFQ-2026-0003');
    });

    it('canVendorRespondPenawaran hanya undangan aktif', () => {
        assert.equal(canVendorRespondPenawaran('dibuka', 'diundang'), true);
        assert.equal(canVendorRespondPenawaran('evaluasi', 'revisi'), true);
        assert.equal(canVendorRespondPenawaran('selesai', 'diundang'), false);
        assert.equal(canVendorRespondPenawaran('dibuka', 'terpilih'), false);
    });

    it('canBuyerDecidePenawaran dan canCancelPenawaran', () => {
        assert.equal(canBuyerDecidePenawaran('dibuka'), true);
        assert.equal(canBuyerDecidePenawaran('selesai'), false);
        assert.equal(canCancelPenawaran('evaluasi'), true);
        assert.equal(canCancelPenawaran('batal'), false);
    });

    it('resolveKatalogPenawaranSort whitelist + default', () => {
        assert.deepEqual(resolveKatalogPenawaranSort('katalog_penawaran_kode', 'asc'), {
            column: 'kp.katalog_penawaran_kode',
            direction: 'asc',
        });
        assert.equal(resolveKatalogPenawaranSort('hack', 'desc').column, 'kp.updated_at');
    });

    it('canManageKontrakDokumen draft/aktif', () => {
        assert.equal(canManageKontrakDokumen('draft'), true);
        assert.equal(canManageKontrakDokumen('aktif'), true);
        assert.equal(canManageKontrakDokumen('selesai'), false);
        assert.equal(canManageKontrakDokumen('batal'), false);
    });

    it('canCompleteKontrak / canCancelKontrak', () => {
        assert.equal(canCompleteKontrak('aktif'), true);
        assert.equal(canCompleteKontrak('selesai'), false);
        assert.equal(canCancelKontrak('aktif'), true);
        assert.equal(canCancelKontrak('batal'), false);
    });

    it('resolveKatalogKontrakSort whitelist', () => {
        assert.equal(resolveKatalogKontrakSort('katalog_kontrak_nilai', 'asc').column, 'kk.katalog_kontrak_nilai');
        assert.equal(resolveKatalogKontrakSort('x', 'desc').column, 'kk.updated_at');
    });
});
