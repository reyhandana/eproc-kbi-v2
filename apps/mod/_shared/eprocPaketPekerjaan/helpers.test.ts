import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GATE_MSG } from '../eprocPengumumanGate.js';
import {
    PP_MSG,
    cekPersyaratanWajib,
    parseApplyItems,
    resolveApplyState,
    resolvePengumumanSort,
    resolveSayaSort,
    segeraBerakhir,
    sisaHari,
    statusSaya,
    urlBerkasMilik,
    visiblePengumumanUntukPenyedia,
    type ApplyInput,
} from './helpers.js';

/** Dasar input yang boleh apply; tiap tes mengubah satu hal. */
function dasar(over: Partial<ApplyInput> = {}): ApplyInput {
    return {
        sudahApply: false,
        paketStatus: 'published',
        metodeTerbuka: true,
        kbliCocok: true,
        vendorAktif: true,
        diblacklist: false,
        punyaTahapPengumuman: true,
        pengumumanStatus: 'diterbitkan',
        mulai: new Date('2026-10-01T00:00:00Z'),
        batasAkhir: new Date('2026-10-10T00:00:00Z'),
        metodeKode: 'tender',
        pakaiPublikasi: true,
        pendaftaranMulai: new Date('2026-10-01T00:00:00Z'),
        pendaftaranBatas: new Date('2026-10-10T00:00:00Z'),
        undanganTerkirim: false,
        tahapStatus: 'ongoing',
        now: new Date('2026-10-05T00:00:00Z'),
        ...over,
    };
}

describe('resolveApplyState', () => {
    it('boleh apply dalam periode', () => {
        assert.deepEqual(resolveApplyState(dasar()), { boleh: true, alasan: null });
    });
    it('menolak dengan alasan yang tepat', () => {
        assert.equal(resolveApplyState(dasar({ sudahApply: true })).alasan, PP_MSG.SUDAH_APPLY);
        assert.equal(resolveApplyState(dasar({ paketStatus: 'draft' })).alasan, PP_MSG.PAKET_TIDAK_AKTIF);
        assert.equal(resolveApplyState(dasar({ kbliCocok: false })).alasan, PP_MSG.KBLI);
        assert.equal(resolveApplyState(dasar({ vendorAktif: false })).alasan, PP_MSG.VENDOR_NONAKTIF);
        assert.equal(resolveApplyState(dasar({ diblacklist: true })).alasan, PP_MSG.BLACKLIST);
        assert.equal(resolveApplyState(dasar({ pengumumanStatus: 'ditarik' })).alasan, GATE_MSG.PENGUMUMAN_BELUM);
        assert.equal(resolveApplyState(dasar({ now: new Date('2026-09-30T00:00:00Z') })).alasan, GATE_MSG.PERIODE_BELUM);
        assert.equal(resolveApplyState(dasar({ now: new Date('2026-10-11T00:00:00Z') })).alasan, GATE_MSG.PERIODE_LEWAT);
        assert.equal(
            resolveApplyState(dasar({ metodeKode: 'penunjukan-langsung', metodeTerbuka: false, kbliCocok: false, pakaiPublikasi: false, pengumumanStatus: 'draf' })).alasan,
            GATE_MSG.UNDANGAN_BELUM,
        );
    });
    it('tanpa tahap pengumuman cukup status paket', () => {
        assert.equal(resolveApplyState(dasar({ punyaTahapPengumuman: false, pengumumanStatus: null, mulai: null, batasAkhir: null })).boleh, true);
    });
});

describe('visiblePengumumanUntukPenyedia', () => {
    it('menampilkan tender terbuka yang KBLI-nya cocok', () => {
        assert.equal(
            visiblePengumumanUntukPenyedia({
                metodeTerbuka: true,
                kbliCocok: true,
                punyaTahapPengumuman: true,
                pengumumanStatus: 'diterbitkan',
                diundang: false,
                pakaiPublikasi: true,
            }),
            true,
        );
    });
    it('menyembunyikan tender terbuka bila KBLI tidak cocok dan tidak diundang', () => {
        assert.equal(
            visiblePengumumanUntukPenyedia({
                metodeTerbuka: true,
                kbliCocok: false,
                punyaTahapPengumuman: true,
                pengumumanStatus: 'diterbitkan',
                diundang: false,
                pakaiPublikasi: true,
            }),
            false,
        );
    });
    it('menampilkan pengadaan terbatas yang mengundang penyedia', () => {
        assert.equal(
            visiblePengumumanUntukPenyedia({
                metodeTerbuka: false,
                kbliCocok: false,
                punyaTahapPengumuman: true,
                pengumumanStatus: 'diterbitkan',
                diundang: true,
                pakaiPublikasi: false,
            }),
            true,
        );
    });
    it('menampilkan undangan meski pengumuman belum diterbitkan', () => {
        assert.equal(
            visiblePengumumanUntukPenyedia({
                metodeTerbuka: false,
                kbliCocok: false,
                punyaTahapPengumuman: true,
                pengumumanStatus: 'draf',
                diundang: true,
                pakaiPublikasi: false,
            }),
            true,
        );
    });
    it('tanpa tahap pengumuman, undangan tetap tampil', () => {
        assert.equal(
            visiblePengumumanUntukPenyedia({
                metodeTerbuka: false,
                kbliCocok: false,
                punyaTahapPengumuman: false,
                pengumumanStatus: null,
                diundang: true,
                pakaiPublikasi: false,
            }),
            true,
        );
    });
});

describe('sisa waktu', () => {
    it('menghitung sisa hari dan segera berakhir', () => {
        const now = new Date('2026-10-05T00:00:00Z');
        assert.equal(sisaHari(new Date('2026-10-08T00:00:00Z'), now), 3);
        assert.equal(sisaHari(null, now), null);
        assert.equal(segeraBerakhir(new Date('2026-10-08T00:00:00Z'), now), true);
        assert.equal(segeraBerakhir(new Date('2026-10-20T00:00:00Z'), now), false);
        assert.equal(segeraBerakhir(new Date('2026-10-01T00:00:00Z'), now), false);
    });
});

describe('persyaratan apply', () => {
    const pers = [
        { paket_persyaratan_id: 'a', nama: 'NIB', wajib: true },
        { paket_persyaratan_id: 'b', nama: 'Surat Pernyataan', wajib: true },
        { paket_persyaratan_id: 'c', nama: 'Brosur', wajib: false },
    ];
    it('normalisasi membuang jenis tak dikenal', () => {
        const items = parseApplyItems([{ paket_persyaratan_id: 'a', jenis: 'upload', url: ' /x ' }, { jenis: 'aneh' }, { paket_persyaratan_id: 'b', jenis: 'pernyataan', pernyataan: true }]);
        assert.equal(items.length, 2);
        assert.equal(items[0].url, '/x');
    });
    it('hanya persyaratan wajib yang diperiksa dan isi harus sesuai jenis', () => {
        assert.deepEqual(cekPersyaratanWajib([], pers), ['NIB', 'Surat Pernyataan']);
        const items = parseApplyItems([{ paket_persyaratan_id: 'a', jenis: 'profil', vendor_dokumen_id: 'v1' }, { paket_persyaratan_id: 'b', jenis: 'pernyataan', pernyataan: false }]);
        assert.deepEqual(cekPersyaratanWajib(items, pers), ['Surat Pernyataan']);
    });
    it('menolak daftar terlalu panjang', () => {
        assert.throws(() => parseApplyItems(new Array(101).fill({ jenis: 'upload' })));
    });
});

describe('urlBerkasMilik', () => {
    it('hanya folder penyedia sendiri', () => {
        assert.equal(urlBerkasMilik('/storage/vendor/v1/lampiran_1.pdf', 'v1'), true);
        assert.equal(urlBerkasMilik('/storage/vendor/v2/lampiran_1.pdf', 'v1'), false);
        assert.equal(urlBerkasMilik('/storage/vendor/v1/../v2/x.pdf', 'v1'), false);
        assert.equal(urlBerkasMilik(null, 'v1'), false);
    });
});

describe('urutan dan status', () => {
    it('kunci asing → urutan bawaan', () => {
        assert.equal(resolvePengumumanSort('drop table', 'asc').column, 'pg.pengumuman_batas_akhir');
        assert.equal(resolvePengumumanSort('judul', 'desc').dir, 'desc');
        assert.equal(resolveSayaSort('x', undefined).column, 'tu.tender_undangan_diundang_pada');
        assert.equal(resolveSayaSort('x', undefined).dir, 'desc');
    });
    it('status keikutsertaan', () => {
        assert.equal(statusSaya('berjalan', null, null, 'v'), 'mengikuti');
        assert.equal(statusSaya('berjalan', 'ditetapkan', 'v', 'v'), 'menang');
        assert.equal(statusSaya('berjalan', 'ditetapkan', 'w', 'v'), 'tidak_lolos');
        assert.equal(statusSaya('dibatalkan', null, null, 'v'), 'dibatalkan');
        assert.equal(statusSaya('selesai', null, null, 'v'), 'selesai');
    });
});
