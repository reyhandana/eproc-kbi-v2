import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    DEFAULT_PASSING_GRADE,
    canKeputusanKualifikasi,
    canNilaiKualifikasi,
    canSetupKualifikasi,
    canUnggahDokumenKual,
    cekSyaratTutup,
    foldKualCounts,
    formatKualifikasiNomor,
    hitungKeputusan,
    hitungSkor,
    parseKeputusanKual,
    parseKode,
    parseKualFilter,
    parseNilai,
    parsePassingGrade,
    parseSkorOpsional,
    parseStatusKual,
    passingGradeFromConfig,
    resolveKualSort,
    sarankanHasil,
    validateRentang,
} from './eprocKualifikasiHelpers.js';

describe('parseKode / nomor', () => {
    it('kualifikasi + alias legacy', () => {
        assert.equal(parseKode('kualifikasi'), 'kualifikasi');
        assert.equal(parseKode('prakualifikasi'), 'prakualifikasi');
        assert.equal(parseKode('pascakualifikasi'), 'pascakualifikasi');
        assert.throws(() => parseKode('aanwijzing'));
    });
    it('nomor KUAL-tahun-urut', () => {
        assert.equal(formatKualifikasiNomor('kualifikasi', 2026, 7), 'KUAL-2026-0007');
        assert.equal(formatKualifikasiNomor('prakualifikasi', 2026, 12), 'KUAL-2026-0012');
    });
});

describe('nilai dan ambang lulus', () => {
    it('parseNilai: 0–100 wajib', () => {
        assert.equal(parseNilai('85.456'), 85.46);
        assert.equal(parseNilai(0), 0);
        assert.throws(() => parseNilai(''));
        assert.throws(() => parseNilai(101));
        assert.throws(() => parseNilai(-1));
        assert.throws(() => parseNilai('abc'));
    });
    it('parseSkorOpsional: kosong → null', () => {
        assert.equal(parseSkorOpsional(''), null);
        assert.equal(parseSkorOpsional('70'), 70);
        assert.throws(() => parseSkorOpsional(120));
    });
    it('parsePassingGrade: kosong → bawaan; luar rentang ditolak', () => {
        assert.equal(parsePassingGrade(''), DEFAULT_PASSING_GRADE);
        assert.equal(parsePassingGrade('75'), 75);
        assert.equal(parsePassingGrade(undefined, 60), 60);
        assert.throws(() => parsePassingGrade(150));
    });
    it('passingGradeFromConfig: kualifikasi / legacy pra, bawaan 70', () => {
        assert.equal(passingGradeFromConfig({ passing_grade_kualifikasi: 80 }, 'kualifikasi'), 80);
        assert.equal(passingGradeFromConfig({ passing_grade_prakualifikasi: 80 }, 'kualifikasi'), 80);
        assert.equal(passingGradeFromConfig({ passing_grade_prakualifikasi: 80 }, 'pascakualifikasi'), 80);
        assert.equal(passingGradeFromConfig({ passing_grade_prakualifikasi: 'x' }, 'prakualifikasi'), 70);
        assert.equal(passingGradeFromConfig(null, 'kualifikasi'), 70);
    });
});

describe('hitungSkor / sarankanHasil', () => {
    it('rata-rata berbobot', () => {
        assert.equal(hitungSkor([{ nilai: 80, bobot: 60 }, { nilai: 60, bobot: 40 }]), 72);
    });
    it('tanpa bobot → rata-rata biasa; kosong → null', () => {
        assert.equal(hitungSkor([{ nilai: 80, bobot: null }, { nilai: 60, bobot: 0 }]), 70);
        assert.equal(hitungSkor([]), null);
    });
    it('saran keputusan mengikuti ambang', () => {
        assert.equal(sarankanHasil(null, 70), 'menunggu');
        assert.equal(sarankanHasil(70, 70), 'lolos');
        assert.equal(sarankanHasil(69.99, 70), 'gugur');
    });
});

describe('parseKeputusanKual', () => {
    it('hasil dikenal; gugur wajib alasan', () => {
        assert.throws(() => parseKeputusanKual({ hasil: 'x' }, 80, 70));
        assert.throws(() => parseKeputusanKual({ hasil: 'gugur', alasan: ' ' }, 50, 70));
        assert.deepEqual(parseKeputusanKual({ hasil: 'gugur', alasan: 'Dokumen tidak sesuai' }, 50, 70), { hasil: 'gugur', alasan: 'Dokumen tidak sesuai' });
    });
    it('lolos di bawah ambang atau tanpa skor wajib alasan', () => {
        assert.deepEqual(parseKeputusanKual({ hasil: 'lolos' }, 80, 70), { hasil: 'lolos', alasan: null });
        assert.throws(() => parseKeputusanKual({ hasil: 'lolos' }, 60, 70));
        assert.throws(() => parseKeputusanKual({ hasil: 'lolos' }, null, 70));
        assert.equal(parseKeputusanKual({ hasil: 'lolos', alasan: 'Pengecualian direksi' }, 60, 70).alasan, 'Pengecualian direksi');
    });
    it('menunggu tidak butuh alasan', () => {
        assert.deepEqual(parseKeputusanKual({ hasil: 'menunggu' }, null, 70), { hasil: 'menunggu', alasan: null });
    });
});

describe('status, filter, urut, hitungan', () => {
    it('parseStatusKual / parseKualFilter', () => {
        assert.equal(parseStatusKual(''), 'draft');
        assert.equal(parseStatusKual('BERJALAN'), 'berjalan');
        assert.throws(() => parseStatusKual('x'));
        assert.equal(parseKualFilter(''), '');
        assert.equal(parseKualFilter('belum'), 'belum');
        assert.throws(() => parseKualFilter('x'));
    });
    it('resolveKualSort whitelist', () => {
        assert.deepEqual(resolveKualSort('mulai', 'desc'), { column: 'k.kualifikasi_mulai', dir: 'desc' });
        assert.equal(resolveKualSort('p.paket_judul; drop', 'asc'), null);
    });
    it('foldKualCounts memuat semua status; tanpa pengaturan = belum', () => {
        assert.deepEqual(foldKualCounts([{ status: null, c: 2 }, { status: 'berjalan', c: '1' }]), { belum: 2, draft: 0, berjalan: 1, selesai: 0 });
    });
    it('validateRentang', () => {
        assert.throws(() => validateRentang(new Date('2026-10-05T11:00:00Z'), new Date('2026-10-05T09:00:00Z')));
        assert.doesNotThrow(() => validateRentang(null, new Date()));
    });
});

describe('aturan boleh-aksi', () => {
    it('pengaturan: paket diumumkan dan belum selesai', () => {
        assert.equal(canSetupKualifikasi('published', undefined), true);
        assert.equal(canSetupKualifikasi('draft', undefined), false);
        assert.equal(canSetupKualifikasi('berjalan', 'selesai'), false);
    });
    it('nilai: pengaturan ada dan belum selesai; dokumen: hanya berjalan', () => {
        assert.equal(canNilaiKualifikasi(null), false);
        assert.equal(canNilaiKualifikasi('draft'), true);
        assert.equal(canNilaiKualifikasi('selesai'), false);
        assert.equal(canUnggahDokumenKual('berjalan'), true);
        assert.equal(canUnggahDokumenKual('draft'), false);
    });
    it('syarat tutup tahap', () => {
        assert.equal(cekSyaratTutup({ total: 0, menunggu: 0 }).ok, false);
        assert.equal(cekSyaratTutup({ total: 3, menunggu: 1 }).ok, false);
        assert.equal(cekSyaratTutup({ total: 3, menunggu: 0 }).ok, true);
    });
});

describe('keputusan dan hitungan peserta', () => {
    it('keputusan hanya saat berjalan', () => {
        assert.equal(canKeputusanKualifikasi('berjalan'), true);
        for (const s of ['draft', 'selesai', '', null]) assert.equal(canKeputusanKualifikasi(s), false);
    });
    it('peserta tanpa baris dihitung menunggu', () => {
        const hasil = new Map([['a', 'lolos'], ['b', 'gugur']]);
        assert.deepEqual(hitungKeputusan(['a', 'b', 'c', 'd'], hasil), { total: 4, menunggu: 2 });
        assert.deepEqual(hitungKeputusan(['a', 'b'], hasil), { total: 2, menunggu: 0 });
        assert.deepEqual(hitungKeputusan([], hasil), { total: 0, menunggu: 0 });
    });
});
