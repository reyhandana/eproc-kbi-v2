/**
 * Tes helper deep-link & label dashboard-procurement.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    deepLinkForTipeDokumen,
    insightTender,
    kelompokProsesPaket,
    labelTipeDokumen,
    num,
    parseTenderFilter,
    sudahPublish,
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
