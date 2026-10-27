/**
 * Tes helper deep-link & label dashboard-procurement.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    bumpBulan,
    deepLinkForTipeDokumen,
    emptyBulanSeries,
    hariRelatif,
    insightTender,
    isPerluTindakan,
    kelompokProsesPaket,
    labelTipeDokumen,
    num,
    parseTenderFilter,
    resolveTenggat,
    sudahPublish,
    TENDER_SORT,
} from './helpers.js';

describe('deepLinkForTipeDokumen', () => {
    it('memetakan request ke /m/request', () => {
        assert.equal(deepLinkForTipeDokumen('request'), '/m/request');
    });
    it('memetakan bast ke contract-bast dan kontrak ke penutupan', () => {
        assert.equal(deepLinkForTipeDokumen('bast'), '/m/contract-bast');
        assert.equal(deepLinkForTipeDokumen('kontrak'), '/m/contract-closure');
    });
    it('fallback ke modul sendiri', () => {
        assert.equal(deepLinkForTipeDokumen('unknown_x'), '/m/dashboard-procurement');
    });
});

describe('labelTipeDokumen / num', () => {
    it('mengganti underscore', () => {
        assert.equal(labelTipeDokumen('vendor_blacklist'), 'vendor blacklist');
    });
    it('num membaca count', () => {
        assert.equal(num({ c: '3' }), 3);
        assert.equal(num(undefined), 0);
    });
});

describe('sudahPublish', () => {
    it('true bila tanggal publish terisi', () => {
        assert.equal(sudahPublish('2026-01-01'), true);
        assert.equal(sudahPublish(null), false);
        assert.equal(sudahPublish(''), false);
    });
});

describe('kelompokProsesPaket', () => {
    it('gagal menggabungkan dibatalkan dan tender ulang', () => {
        assert.equal(kelompokProsesPaket('dibatalkan'), 'gagal');
        assert.equal(kelompokProsesPaket('tender_ulang'), 'gagal');
        assert.equal(kelompokProsesPaket('berjalan'), 'berjalan');
        assert.equal(kelompokProsesPaket('published'), 'berjalan');
        assert.equal(kelompokProsesPaket('evaluasi'), 'berjalan');
    });
});

describe('parseTenderFilter', () => {
    it('pic saya mengisi pic dari user login', () => {
        const f = parseTenderFilter({ pic_saya: true }, 'u-1', 2026);
        assert.equal(f.pic_user_id, 'u-1');
        assert.equal(f.tahun, 2026);
    });
    it('pic saya mati tidak memaksa user', () => {
        const f = parseTenderFilter({ pic_user_id: 'u-9' }, 'u-1', 2026);
        assert.equal(f.pic_user_id, 'u-9');
    });
});

describe('insightTender', () => {
    it('tiga kalimat', () => {
        const teks = insightTender({
            metodeTeratas: 'Tender',
            persenMetode: 40,
            tahapTeratas: 'Evaluasi',
            gagal: 2,
            belumPublish: 3,
        });
        assert.equal(teks.length, 3);
        assert.match(teks[2], /2/);
        assert.match(teks[2], /3/);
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

describe('hariRelatif / isPerluTindakan', () => {
    it('hari ini dan lewat', () => {
        assert.equal(hariRelatif('2026-10-27', '2026-10-27'), 'Hari ini');
        assert.equal(hariRelatif('2026-10-20', '2026-10-27'), '7 hari lewat');
        assert.equal(hariRelatif('2026-10-28', '2026-10-27'), 'Besok');
        assert.equal(hariRelatif('2026-10-30', '2026-10-27'), 'Dalam 3 hari');
        assert.equal(hariRelatif(null, '2026-10-27'), '—');
        assert.equal(isPerluTindakan('2026-10-27', '2026-10-27'), true);
        assert.equal(isPerluTindakan('2026-10-28', '2026-10-27'), false);
        assert.equal(isPerluTindakan(null, '2026-10-27'), false);
    });
});

describe('bumpBulan', () => {
    it('menambah indeks bulan tahun cocok', () => {
        const s = emptyBulanSeries();
        bumpBulan(s, '2026-06-15', 2026);
        bumpBulan(s, '2026-06-20', 2026, 2);
        bumpBulan(s, '2025-06-15', 2026);
        assert.equal(s[5], 3);
        assert.equal(s[0], 0);
    });
});

describe('TENDER_SORT', () => {
    it('memuat tenggat dan paket_hps', () => {
        assert.ok(TENDER_SORT.includes('tenggat'));
        assert.ok(TENDER_SORT.includes('paket_hps'));
        assert.ok(TENDER_SORT.includes('perlu_tindakan'));
    });
});
