import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    bebanKerjaAktifPercent,
    bebanKerjaSections,
    deepLinkForTipeDokumen,
    formatNilaiHpsRingkas,
    hariRelatif,
    isPerluTindakan,
    isSegera,
    labelPaketStatus,
    resolveTenggat,
    severityPaketStatus,
} from './helpers.js';
import { getProcurementHomeSummaryDummy } from './dashboardDummy.js';

describe('dummy payload', () => {
    it('memuat field wajib ProcurementHomeSummary', () => {
        const s = getProcurementHomeSummaryDummy({});
        assert.equal(s.is_dummy, true);
        assert.equal(s.data_source, 'dummy');
        assert.ok(s.profile.display_name);
        assert.equal(typeof s.stats.paket_pic, 'number');
        assert.equal(typeof s.stats.nilai_hps_label, 'string');
        assert.equal(s.beban_kerja.sections.length, 4);
        assert.ok(Array.isArray(s.perlu_tindakan));
        assert.ok(Array.isArray(s.paket_prioritas));
        assert.ok(s.paket_prioritas.length <= 8);
        assert.ok(s.antrian_approval.length <= 8);
        assert.ok(s.aktivitas.length <= 8);
    });
});

describe('resolveTenggat', () => {
    it('mengutamakan tahap ongoing', () => {
        const r = resolveTenggat({ tahapSelesai: '2026-10-19', paketSelesai: '2026-12-01' });
        assert.equal(r.tenggat, '2026-10-19');
        assert.equal(r.sumber, 'tahap');
    });
    it('fallback ke tanggal paket', () => {
        const r = resolveTenggat({ tahapSelesai: null, paketSelesai: '2026-12-01T00:00:00.000Z' });
        assert.equal(r.tenggat, '2026-12-01');
        assert.equal(r.sumber, 'paket');
    });
    it('null bila keduanya kosong', () => {
        const r = resolveTenggat({ tahapSelesai: null, paketSelesai: null });
        assert.equal(r.tenggat, null);
        assert.equal(r.sumber, null);
    });
});

describe('hariRelatif / isPerluTindakan / isSegera', () => {
    it('label dan flag tenggat', () => {
        assert.equal(hariRelatif('2026-10-27', '2026-10-27'), 'Hari ini');
        assert.equal(hariRelatif('2026-10-20', '2026-10-27'), '7 hari lewat');
        assert.equal(hariRelatif('2026-10-28', '2026-10-27'), 'Besok');
        assert.equal(hariRelatif('2026-10-30', '2026-10-27'), 'Dalam 3 hari');
        assert.equal(hariRelatif(null, '2026-10-27'), '—');
        assert.equal(isPerluTindakan('2026-10-27', '2026-10-27'), true);
        assert.equal(isPerluTindakan('2026-10-28', '2026-10-27'), false);
        assert.equal(isPerluTindakan(null, '2026-10-27'), false);
        assert.equal(isSegera('2026-10-27', '2026-10-27'), true);
        assert.equal(isSegera('2026-11-03', '2026-10-27'), true);
        assert.equal(isSegera('2026-11-04', '2026-10-27'), false);
        assert.equal(isSegera(null, '2026-10-27'), false);
    });
});

describe('formatNilaiHpsRingkas', () => {
    it('memformat M / Jt / nol', () => {
        assert.equal(formatNilaiHpsRingkas(12_400_000_000), 'Rp12,4 M');
        assert.equal(formatNilaiHpsRingkas(3_450_000), 'Rp3,45 Jt');
        assert.equal(formatNilaiHpsRingkas(0), 'Rp0');
    });
});

describe('bebanKerja', () => {
    it('pecahan 4 ember dan persen aktif sehat', () => {
        const sections = bebanKerjaSections({ draft_siap: 2, berjalan: 3, evaluasi: 1, selesai_tahun: 4 });
        assert.equal(sections.length, 4);
        assert.equal(sections[0].key, 'draft_siap');
        assert.equal(sections[0].count, 2);
        assert.equal(sections[0].percent, 20);
        assert.equal(bebanKerjaAktifPercent(5, 2), 60);
        assert.equal(bebanKerjaAktifPercent(0, 0), 0);
    });
});

describe('label status dan deep-link', () => {
    it('label paket dan approval', () => {
        assert.equal(labelPaketStatus('berjalan'), 'Berjalan');
        assert.equal(severityPaketStatus('selesai'), 'success');
        assert.equal(severityPaketStatus('dibatalkan'), 'danger');
        assert.equal(deepLinkForTipeDokumen('request'), '/m/request');
        assert.equal(deepLinkForTipeDokumen('plan'), '/m/plan');
        assert.equal(deepLinkForTipeDokumen('unknown-x'), '/m/inbox');
    });
});
