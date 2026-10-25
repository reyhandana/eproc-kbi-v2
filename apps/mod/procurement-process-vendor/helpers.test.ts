import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    canAct,
    isInteraktif,
    moduleKerjaFor,
    pickTahapAktifId,
    tampilUntukVendor,
} from './helpers.js';

describe('tampilUntukVendor', () => {
    it('selalu tampil untuk tahap interaktif', () => {
        assert.equal(tampilUntukVendor('aanwijzing', false), true);
        assert.equal(tampilUntukVendor('penawaran_harga', null), true);
    });
    it('hormati flag tampil_vendor untuk tahap non-interaktif', () => {
        assert.equal(tampilUntukVendor('evaluasi', false), false);
        assert.equal(tampilUntukVendor('evaluasi', true), true);
        assert.equal(tampilUntukVendor('evaluasi', null), true);
    });
});

describe('canAct', () => {
    it('hanya ongoing/closed dengan modul kerja', () => {
        assert.equal(canAct('pending', 'stage-aanwijzing-process'), false);
        assert.equal(canAct('skipped', 'stage-aanwijzing-process'), false);
        assert.equal(canAct('ongoing', null), false);
        assert.equal(canAct('ongoing', 'stage-aanwijzing-process'), true);
        assert.equal(canAct('closed', 'stage-aanwijzing-process'), true);
    });
});

describe('moduleKerjaFor / isInteraktif', () => {
    it('memetakan kode dikenal', () => {
        assert.equal(moduleKerjaFor('aanwijzing')?.module_id, 'stage-aanwijzing-process');
        assert.equal(moduleKerjaFor('penawaran_harga'), null);
        assert.equal(moduleKerjaFor('evaluasi'), null);
        assert.equal(isInteraktif('beauty_contest'), true);
        assert.equal(isInteraktif('pengumuman'), false);
    });
});

describe('pickTahapAktifId', () => {
    it('utamakan ongoing interaktif', () => {
        const list = [
            { paket_tahap_id: 'a', status: 'closed', interaktif: true },
            { paket_tahap_id: 'b', status: 'ongoing', interaktif: false },
            { paket_tahap_id: 'c', status: 'ongoing', interaktif: true },
            { paket_tahap_id: 'd', status: 'pending', interaktif: true },
        ];
        assert.equal(pickTahapAktifId(list), 'c');
    });
    it('fallback ongoing lalu pertama', () => {
        assert.equal(
            pickTahapAktifId([
                { paket_tahap_id: 'x', status: 'pending' },
                { paket_tahap_id: 'y', status: 'ongoing' },
            ]),
            'y',
        );
        assert.equal(pickTahapAktifId([{ paket_tahap_id: 'z', status: 'pending' }]), 'z');
        assert.equal(pickTahapAktifId([]), null);
    });
});
