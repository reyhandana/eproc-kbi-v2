import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    activationBlocked,
    aktivasiDitahanWajib,
    assertReviewDecision,
    evaluateOnboarding,
    evaluateTenderRequirements,
    profileSourcesSatisfied,
    requirementInstanceKey,
    targetKelengkapanCatalog,
    verifiedCompletion,
    type KelengkapanDoc,
    type KelengkapanFacts,
} from './eprocVendorRequirementRules.js';

describe('verifiedCompletion', () => {
    it('mengabaikan jenis yang tidak dihitung dan pending', () => {
        const result = verifiedCompletion([
            { kode: 'NIB', weight: 1, counted: true, critical: true, applicable: true, approvedUsable: true },
            { kode: 'AKTA_PENDIRIAN', weight: 1, counted: true, critical: true, applicable: true, approvedUsable: true },
            { kode: 'AKTA_PERUBAHAN', weight: 1, counted: true, critical: false, applicable: true, approvedUsable: false },
            { kode: 'ISO', weight: 5, counted: false, critical: false, applicable: true, approvedUsable: false },
        ]);
        assert.equal(result.percent, 67);
        assert.deepEqual(result.criticalMissing, []);
    });

    it('menandai item kritis yang belum disetujui', () => {
        const result = verifiedCompletion([
            { kode: 'NIB', weight: 1, counted: true, critical: true, applicable: true, approvedUsable: false },
        ]);
        assert.equal(result.percent, 0);
        assert.deepEqual(result.criticalMissing, ['NIB']);
    });
});

describe('activationBlocked', () => {
    it('menolak di bawah ambang', () => {
        assert.match(activationBlocked(80, 90, []) ?? '', /80%/);
    });

    it('lolos bila ambang dan kritis terpenuhi', () => {
        assert.equal(activationBlocked(90, 90, []), null);
    });
});

describe('profileSourcesSatisfied', () => {
    it('all menuntut setiap sumber, any menuntut salah satu, conditional opsional', () => {
        assert.equal(
            profileSourcesSatisfied([
                { kode: 'AKTA_PENDIRIAN', operator: 'all', selected: true },
                { kode: 'AKTA_PERUBAHAN', operator: 'conditional', selected: false },
            ]),
            true,
        );
        assert.equal(
            profileSourcesSatisfied([
                { kode: 'IZIN', operator: 'any', selected: false },
                { kode: 'IZIN2', operator: 'any', selected: true },
            ]),
            true,
        );
        assert.equal(profileSourcesSatisfied([{ kode: 'NIB', operator: 'all', selected: false }]), false);
    });
});

describe('assertReviewDecision', () => {
    it('revisi dan tolak wajib catatan', () => {
        assert.throws(() => assertReviewDecision('revision', '  '), /Catatan/);
        assert.equal(assertReviewDecision('approve', ''), 'approve');
    });
});

/** Fakta kosong untuk satu tipe penyedia. */
function factsKosong(vendorTipe: 'perorangan' | 'badan'): KelengkapanFacts {
    return {
        vendorTipe,
        nama: '',
        npwp: '',
        hasKategori: false,
        email: '',
        telp: '',
        hasBidang: false,
        picOk: false,
        alamatOk: false,
        pengurusOk: false,
        kbliCount: 0,
        hasNib: false,
        bankCount: 0,
        pengalamanCount: 0,
        today: '2026-10-31',
    };
}

/** Berkas draf yang punya nomor dan tautan. */
function berkas(kode: string, extra: Partial<KelengkapanDoc> = {}): KelengkapanDoc {
    return {
        kode,
        kategori: '',
        periodKey: null,
        nomor: '1',
        hasFile: true,
        reviewStatus: 'draft',
        berlakuSampai: null,
        approvedVersion: false,
        hasRequirementType: true,
        ...extra,
    };
}

describe('evaluateOnboarding', () => {
    const catalog = targetKelengkapanCatalog();

    it('perorangan punya 3 unit dan badan 13, NPWP dan PIC tidak menambah slot orang', () => {
        const orang = evaluateOnboarding(catalog, factsKosong('perorangan'), []);
        const badan = evaluateOnboarding(catalog, factsKosong('badan'), []);
        assert.equal(orang.total, 6);
        assert.deepEqual(orang.sections.map((s) => s.key), ['identitas', 'ktp', 'izin', 'alamat', 'pembayaran', 'pengalaman']);
        assert.equal(orang.sections.some((s) => s.key === 'pic'), false);
        assert.equal(badan.total, 16);
        assert.equal(badan.sections.some((s) => s.key === 'npwp'), false);
        assert.equal(orang.dataPercent, 0);
    });

    it('penyebut kosong bukan 100 persen', () => {
        const out = evaluateOnboarding([], factsKosong('badan'), []);
        assert.equal(out.configured, false);
        assert.equal(out.dataPercent, null);
        assert.equal(out.verifiedPercent, null);
        assert.equal(out.canSubmit, false);
    });

    it('dua berkas pajak pada bulan yang sama mengisi satu slot', () => {
        const docs = [
            berkas('LAP_PAJAK', { periodKey: '2026-01', kategori: 'pajak' }),
            berkas('LAP_PAJAK', { periodKey: '2026-01', kategori: 'pajak' }),
            berkas('LAP_KEUANGAN', { periodKey: '2026-07', kategori: 'keuangan' }),
            berkas('LAP_KEUANGAN_AUDIT', { periodKey: '2026-07', kategori: 'keuangan' }),
        ];
        const out = evaluateOnboarding(catalog, factsKosong('badan'), docs);
        assert.deepEqual(
            [out.sections.find((s) => s.key === 'pajak')?.filled, out.sections.find((s) => s.key === 'pajak')?.total],
            [1, 3],
        );
        assert.equal(out.sections.find((s) => s.key === 'keuangan')?.filled, 1);
    });

    it('akta perubahan tidak mengisi akta pendirian', () => {
        const out = evaluateOnboarding(catalog, factsKosong('badan'), [berkas('AKTA_PERUBAHAN', { kategori: 'akta' })]);
        assert.equal(out.sections.find((s) => s.key === 'akta')?.complete, false);
    });

    it('draf atau revisi menahan verifikasi meski versi lama sudah disetujui', () => {
        const docs = [
            berkas('NIB', { nomor: '1234567890123', reviewStatus: 'approved', approvedVersion: true, berlakuSampai: '2027-01-01' }),
            berkas('NIB', { nomor: '1234567890123', reviewStatus: 'revision_required', approvedVersion: false }),
        ];
        const out = evaluateOnboarding(catalog, factsKosong('badan'), docs);
        const nib = out.sections.find((s) => s.key === 'nib');
        assert.equal(nib?.complete, true);
        assert.equal(nib?.verified, false);
        assert.match(aktivasiDitahanWajib(out) ?? '', /NIB/);
    });

    it('persen data memuat pembayaran dan pengalaman; canSubmit tidak menuntut keduanya', () => {
        const facts: KelengkapanFacts = {
            ...factsKosong('badan'),
            nama: 'PT A',
            npwp: '123456789012345',
            hasKategori: true,
            email: 'a@x.id',
            telp: '021',
            hasBidang: true,
            picOk: true,
            alamatOk: true,
            pengurusOk: true,
            kbliCount: 1,
            hasNib: true,
            bankCount: 0,
            pengalamanCount: 0,
        };
        const docs = [
            berkas('NIB', { nomor: '1234567890123', kategori: 'nib' }),
            berkas('IZIN', { kategori: 'izin' }),
            berkas('AKTA_PENDIRIAN', { kategori: 'akta' }),
            berkas('LAP_PAJAK', { periodKey: '2026-01', kategori: 'pajak' }),
            berkas('LAP_PAJAK', { periodKey: '2026-02', kategori: 'pajak' }),
            berkas('LAP_PAJAK', { periodKey: '2026-03', kategori: 'pajak' }),
            berkas('LAP_KEUANGAN', { periodKey: '2026-01', kategori: 'keuangan' }),
            berkas('LAP_KEUANGAN', { periodKey: '2026-02', kategori: 'keuangan' }),
            berkas('LAP_KEUANGAN', { periodKey: '2026-03', kategori: 'keuangan' }),
        ];
        const out = evaluateOnboarding(catalog, facts, docs);
        assert.equal(out.sections.find((s) => s.key === 'pembayaran')?.complete, false);
        assert.equal(out.sections.find((s) => s.key === 'pengalaman')?.complete, false);
        assert.equal(out.canSubmit, true);
        assert.ok(out.dataPercent !== null && out.dataPercent < 100);
        assert.ok((out.verifiedPercent ?? 0) < 100);
        assert.match(aktivasiDitahanWajib(out) ?? '', /belum disetujui/);
    });

    it('semua wajib disetujui mengizinkan aktivasi meski pembayaran dan pengalaman kosong', () => {
        const facts: KelengkapanFacts = {
            ...factsKosong('badan'),
            nama: 'PT A',
            npwp: '123456789012345',
            hasKategori: true,
            email: 'a@x.id',
            telp: '021',
            hasBidang: true,
            picOk: true,
            alamatOk: true,
            pengurusOk: true,
            kbliCount: 1,
            hasNib: true,
            bankCount: 0,
            pengalamanCount: 0,
        };
        const setuju = { reviewStatus: 'approved' as const, approvedVersion: true };
        const docs = [
            berkas('NIB', { nomor: '1234567890123', kategori: 'nib', berlakuSampai: '2027-01-01', ...setuju }),
            berkas('IZIN', { kategori: 'izin', berlakuSampai: '2027-12-31', ...setuju }),
            berkas('AKTA_PENDIRIAN', { kategori: 'akta', ...setuju }),
            berkas('LAP_PAJAK', { periodKey: '2026-01', kategori: 'pajak', ...setuju }),
            berkas('LAP_PAJAK', { periodKey: '2026-02', kategori: 'pajak', ...setuju }),
            berkas('LAP_PAJAK', { periodKey: '2026-03', kategori: 'pajak', ...setuju }),
            berkas('LAP_KEUANGAN', { periodKey: '2026-01', kategori: 'keuangan', ...setuju }),
            berkas('LAP_KEUANGAN', { periodKey: '2026-02', kategori: 'keuangan', ...setuju }),
            berkas('LAP_KEUANGAN', { periodKey: '2026-03', kategori: 'keuangan', ...setuju }),
        ];
        const out = evaluateOnboarding(catalog, facts, docs);
        assert.equal(out.verifiedPercent, 100);
        assert.ok(out.dataPercent !== null && out.dataPercent < 100);
        assert.equal(aktivasiDitahanWajib(out), null);
        assert.equal(out.sections.some((s) => s.key === 'pembayaran' && s.profileOnly), true);
    });

    it('izin wajib minimal satu, penambahan yang belum disetujui menahan verifikasi', () => {
        const facts: KelengkapanFacts = { ...factsKosong('badan'), nama: 'PT A' };
        const setuju = { reviewStatus: 'approved' as const, approvedVersion: true, berlakuSampai: '2027-12-31' };
        const kosong = evaluateOnboarding(catalog, facts, []);
        assert.equal(kosong.sections.find((s) => s.key === 'izin')?.complete, false);
        const satu = evaluateOnboarding(catalog, facts, [berkas('IZIN', { kategori: 'izin', ...setuju })]);
        assert.equal(satu.sections.find((s) => s.key === 'izin')?.verified, true);
        const tambah = evaluateOnboarding(catalog, facts, [
            berkas('IZIN', { kategori: 'izin', ...setuju }),
            berkas('IZIN', { kategori: 'izin', nomor: 'BARU', reviewStatus: 'draft', approvedVersion: false }),
        ]);
        const izin = tambah.sections.find((s) => s.key === 'izin');
        assert.equal(izin?.complete, true);
        assert.equal(izin?.verified, false);
        assert.match(aktivasiDitahanWajib(tambah) ?? '', /Izin Usaha/);
    });
});

describe('evaluateTenderRequirements', () => {
    it('conditional tidak menghalangi dan satu berkas keuangan cukup', () => {
        const akta = evaluateTenderRequirements(
            [
                {
                    kode: 'REQ_AKTA',
                    sourceMode: 'profile_or_upload',
                    jenisDokumenKode: 'AKTA_PENDIRIAN',
                    maps: [
                        { kelengkapanKode: 'AKTA_PENDIRIAN', operator: 'all' },
                        { kelengkapanKode: 'AKTA_PERUBAHAN', operator: 'conditional' },
                        { kelengkapanKode: 'AKTA_AHU', operator: 'conditional' },
                    ],
                },
            ],
            [{ kelengkapanKode: 'AKTA_PENDIRIAN', jenisDokumenKode: 'AKTA_PENDIRIAN', vendorDokumenId: 'd1', usable: true, origin: 'profile' }],
        );
        assert.equal(akta[0]?.satisfied, true);
        assert.equal(akta[0]?.via, 'profile');
        const lk = evaluateTenderRequirements(
            [
                {
                    kode: 'REQ_LK',
                    sourceMode: 'profile_or_upload',
                    jenisDokumenKode: 'LAP_KEUANGAN',
                    maps: [
                        { kelengkapanKode: 'LAP_KEUANGAN', operator: 'any' },
                        { kelengkapanKode: 'LAP_KEUANGAN_AUDIT', operator: 'any' },
                        { kelengkapanKode: 'LAP_KEUANGAN_NONAUDIT', operator: 'any' },
                    ],
                },
            ],
            [{ kelengkapanKode: 'LAP_KEUANGAN_AUDIT', jenisDokumenKode: 'LAP_KEUANGAN_AUDIT', vendorDokumenId: 'd2', usable: true, origin: 'profile' }],
        );
        assert.equal(lk[0]?.satisfied, true);
    });
});

describe('requirementInstanceKey', () => {
    it('periode memakai kunci bulan, bukan id dokumen baru', () => {
        assert.equal(requirementInstanceKey('PERIOD', true, 'doc-1', '2026-03'), '2026-03');
        assert.equal(requirementInstanceKey('PERIOD', true, 'doc-1', 'Maret 2026'), null);
        assert.equal(requirementInstanceKey('NONE', true, 'doc-1', null), 'doc-1');
        assert.equal(requirementInstanceKey('NONE', false, 'doc-1', null), null);
    });
});
