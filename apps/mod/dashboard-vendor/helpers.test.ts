import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    abaikanStatusPadaScope,
    blacklistAktif,
    bentukBadan,
    bucketAntrean,
    bucketKlasifikasi,
    indeksSisaBerlaku,
    kelompokDokumenHabis,
    labelKanal,
    insightPopulasi,
    koordinatValid,
    parsePopulasiFilter,
    persenKartu,
    predikatSkor,
    resolveVendorSort,
} from './helpers.js';

describe('predikat dan klasifikasi', () => {
    it('memetakan seluruh batas skor ke predikat', () => {
        assert.equal(predikatSkor(81), 'Sangat Baik');
        assert.equal(predikatSkor(71), 'Baik');
        assert.equal(predikatSkor(61), 'Cukup');
        assert.equal(predikatSkor(60), 'Perlu Perbaikan');
        assert.equal(predikatSkor(null), null);
        assert.equal(predikatSkor(-1), null);
    });

    it('mengelompokkan klasifikasi usaha', () => {
        assert.equal(bucketKlasifikasi('Usaha Mikro'), 'Kecil');
        assert.equal(bucketKlasifikasi('Kecil'), 'Kecil');
        assert.equal(bucketKlasifikasi('Menengah'), 'Menengah');
        assert.equal(bucketKlasifikasi('Besar'), 'Besar');
        assert.equal(bucketKlasifikasi(''), 'Lainnya');
        assert.equal(bucketKlasifikasi('lain'), 'Lainnya');
    });

    it('memetakan bentuk badan, kanal, dokumen, dan antrean', () => {
        assert.equal(bentukBadan('perorangan', 'PT Salah'), 'Perorangan');
        assert.equal(bentukBadan('badan', 'PT Sumber'), 'PT');
        assert.equal(bentukBadan('badan', 'CV Mitra'), 'CV');
        assert.equal(bentukBadan('badan', 'Koperasi Tani'), 'Koperasi');
        assert.equal(bentukBadan('badan', 'Firma Jaya'), 'Firma');
        assert.equal(bentukBadan('badan', 'UD Makmur'), 'Badan usaha');
        assert.equal(labelKanal('registrasi'), 'Mandiri (Portal)');
        assert.equal(labelKanal('usulan'), 'Usulan unit');
        assert.equal(labelKanal('migrasi'), 'Migrasi Data');
        assert.equal(labelKanal('admin'), 'Input Admin');
        assert.equal(kelompokDokumenHabis('SBU Konstruksi', 'izin'), 'SBU / Sertifikat');
        assert.equal(kelompokDokumenHabis('ISO 9001', 'izin'), 'ISO / Standar');
        assert.equal(kelompokDokumenHabis('Surat dukungan', 'izin'), 'Surat Dukungan');
        assert.equal(kelompokDokumenHabis('Izin lokasi', 'izin'), 'Dok. Perizinan');
        assert.equal(bucketAntrean(2), '0–2 hari');
        assert.equal(bucketAntrean(5), '3–5 hari');
        assert.equal(bucketAntrean(10), '6–10 hari');
        assert.equal(bucketAntrean(11), '>10 hari');
        const today = new Date(2026, 9, 26);
        assert.equal(indeksSisaBerlaku(new Date(2026, 10, 10), today), 0);
        assert.equal(indeksSisaBerlaku(new Date(2026, 11, 10), today), 1);
        assert.equal(indeksSisaBerlaku(new Date(2027, 0, 10), today), 2);
        assert.equal(indeksSisaBerlaku(new Date(2027, 1, 1), today), null);
    });
});

describe('filter dan insight', () => {
    it('membuang status dan tipe asing serta fallback tahun', () => {
        const f = parsePopulasiFilter({ status: 'hapus', tipe: 'asing', tahun: 1999 }, new Date('2026-01-01'));
        assert.equal(f.status, '');
        assert.equal(f.tipe, '');
        assert.equal(f.tahun, 2026);
    });

    it('mengabaikan status hanya untuk facet status', () => {
        assert.equal(abaikanStatusPadaScope('status-facet'), true);
        assert.equal(abaikanStatusPadaScope('table'), false);
        assert.equal(abaikanStatusPadaScope('widget'), false);
    });

    it('persen kosong bila total nol', () => {
        assert.equal(persenKartu(1, 0), null);
        assert.equal(persenKartu(1, 4), 25);
    });

    it('menyusun kalimat tanpa istilah tabel', () => {
        const teks = insightPopulasi({
            total: 10,
            terverifikasi: 4,
            dalamVerifikasi: 3,
            blacklist: 1,
            klasifikasiTerbanyak: null,
            provinsiTerbanyak: null,
        }).join(' ');
        assert.match(teks, /berstatus aktif/);
        assert.match(teks, /onboarding atau verifikasi/);
        assert.match(teks, /blacklist/);
        assert.equal(teks.includes('vendor_status'), false);
        assert.ok(teks.split('.').filter(Boolean).length <= 3);
    });
});

describe('blacklist, koordinat, dan urutan', () => {
    it('menentukan blacklist aktif pada tanggal acuan', () => {
        const today = new Date('2026-10-25T08:00:00Z');
        assert.equal(blacklistAktif({ status: 'active', mulai: '2026-10-01', selesai: '2026-10-25' }, today), true);
        assert.equal(blacklistAktif({ status: 'active', mulai: '2026-10-26', selesai: null }, today), false);
        assert.equal(blacklistAktif({ status: 'revoked', mulai: '2026-01-01', selesai: null }, today), false);
    });

    it('mewajibkan pasangan koordinat lengkap dan valid', () => {
        assert.equal(koordinatValid(-6.2, 106.8), true);
        assert.equal(koordinatValid(-6.2, null), false);
        assert.equal(koordinatValid(91, 106.8), false);
    });

    it('memakai whitelist sort dan fallback nama', () => {
        assert.deepEqual(resolveVendorSort({ sort_field: 'created_at', sort_order: 'desc' }), {
            column: 'v.created_at',
            direction: 'desc',
        });
        assert.deepEqual(resolveVendorSort({ sort_field: 'drop table', sort_order: 'desc' }), {
            column: 'v.vendor_nama',
            direction: 'desc',
        });
    });
});
