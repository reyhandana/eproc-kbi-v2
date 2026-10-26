import { describe, expect, it } from 'vitest';
import {
    canBuyerDecidePenawaran,
    canCancelPenawaran,
    canVendorRespondPenawaran,
    formatKatalogPenawaranKode,
    resolveKatalogPenawaranSort,
} from './eprocKatalogHelpers.js';

describe('eprocKatalogHelpers penawaran', () => {
    it('formatKatalogPenawaranKode pads sequence', () => {
        expect(formatKatalogPenawaranKode(2026, 3)).toBe('RFQ-2026-0003');
    });

    it('canVendorRespondPenawaran hanya undangan aktif', () => {
        expect(canVendorRespondPenawaran('dibuka', 'diundang')).toBe(true);
        expect(canVendorRespondPenawaran('evaluasi', 'revisi')).toBe(true);
        expect(canVendorRespondPenawaran('selesai', 'diundang')).toBe(false);
        expect(canVendorRespondPenawaran('dibuka', 'terpilih')).toBe(false);
    });

    it('canBuyerDecidePenawaran dan canCancelPenawaran', () => {
        expect(canBuyerDecidePenawaran('dibuka')).toBe(true);
        expect(canBuyerDecidePenawaran('selesai')).toBe(false);
        expect(canCancelPenawaran('evaluasi')).toBe(true);
        expect(canCancelPenawaran('batal')).toBe(false);
    });

    it('resolveKatalogPenawaranSort whitelist + default', () => {
        expect(resolveKatalogPenawaranSort('katalog_penawaran_kode', 'asc')).toEqual({
            column: 'kp.katalog_penawaran_kode',
            direction: 'asc',
        });
        expect(resolveKatalogPenawaranSort('hack', 'desc').column).toBe('kp.updated_at');
    });
});
