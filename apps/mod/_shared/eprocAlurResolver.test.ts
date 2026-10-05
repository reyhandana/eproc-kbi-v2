import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    pickAlur,
    planTugasFromLevels,
    resolveAlurForApproval,
    type AlurCandidate,
    type AlurLevelRow,
    type AlurStore,
    type OrganisasiNode,
} from './eprocAlurResolver.js';

const INS_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const INS_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

/** Kandidat alur ringkas untuk tes. */
function alur(id: string, over: Partial<AlurCandidate> = {}): AlurCandidate {
    return {
        alur_id: id,
        alur_nama: `Alur ${id}`,
        instansi_id: null,
        alur_nilai_min: null,
        alur_nilai_max: null,
        created_at: '2026-01-01T00:00:00Z',
        ...over,
    };
}

/** Langkah alur ringkas untuk tes. */
function level(sort: number, over: Partial<AlurLevelRow> = {}): AlurLevelRow {
    return {
        alur_level_id: `lv-${sort}`,
        alur_level_sort: sort,
        alur_level_deskripsi: `Langkah ${sort}`,
        alur_step: 'Jabatan',
        organisasi_level_id: null,
        organisasi_id: null,
        jabatan_id: `jab-${sort}`,
        pilihan_flag: null,
        tembusan: 0,
        alur_aksi: 'next',
        alur_level_active: 1,
        ...over,
    };
}

describe('pickAlur', () => {
    it('tanpa kandidat → null', () => {
        assert.equal(pickAlur([], { instansiId: null, nilai: 10 }), null);
    });

    it('alur instansi pemohon menang atas alur semua instansi; instansi lain diabaikan', () => {
        const picked = pickAlur([alur('all'), alur('a', { instansi_id: INS_A }), alur('b', { instansi_id: INS_B })], {
            instansiId: INS_A,
            nilai: null,
        });
        assert.equal(picked?.alur_id, 'a');
        const other = pickAlur([alur('b', { instansi_id: INS_B })], { instansiId: INS_A, nilai: null });
        assert.equal(other, null);
    });

    it('rentang nilai: min inklusif, max eksklusif', () => {
        const kecil = alur('kecil', { alur_nilai_min: 0, alur_nilai_max: 50 });
        const besar = alur('besar', { alur_nilai_min: 50 });
        assert.equal(pickAlur([kecil, besar], { instansiId: null, nilai: 49.99 })?.alur_id, 'kecil');
        assert.equal(pickAlur([kecil, besar], { instansiId: null, nilai: 50 })?.alur_id, 'besar');
    });

    it('tanpa nilai dokumen hanya alur tanpa rentang', () => {
        const ranged = alur('ranged', { alur_nilai_min: 0, alur_nilai_max: 10 });
        const plain = alur('plain');
        assert.equal(pickAlur([ranged, plain], { instansiId: null, nilai: null })?.alur_id, 'plain');
        assert.equal(pickAlur([ranged], { instansiId: null, nilai: null }), null);
    });

    it('alur berentang menang atas alur tanpa rentang bila nilai cocok', () => {
        const ranged = alur('ranged', { alur_nilai_min: 0, alur_nilai_max: 100, created_at: '2026-02-01T00:00:00Z' });
        const plain = alur('plain', { created_at: '2026-01-01T00:00:00Z' });
        assert.equal(pickAlur([plain, ranged], { instansiId: null, nilai: 10 })?.alur_id, 'ranged');
    });

    it('tie-break: dibuat paling lama, lalu alur_id', () => {
        const a = alur('b', { created_at: '2026-01-01T00:00:00Z' });
        const b = alur('a', { created_at: '2026-01-01T00:00:00Z' });
        const c = alur('c', { created_at: '2025-12-01T00:00:00Z' });
        assert.equal(pickAlur([a, b], { instansiId: null, nilai: null })?.alur_id, 'a');
        assert.equal(pickAlur([a, b, c], { instansiId: null, nilai: null })?.alur_id, 'c');
    });
});

describe('planTugasFromLevels', () => {
    it('urut menurut sort dan melewati langkah nonaktif', () => {
        const out = planTugasFromLevels([level(2), level(1), level(3, { alur_level_active: 0 })]);
        assert.deepEqual(
            out.map((l) => l.alur_level_sort),
            [1, 2],
        );
    });

    it('tembusan tidak jadi tugas', () => {
        const out = planTugasFromLevels([level(1), level(2, { tembusan: 1 }), level(3)]);
        assert.deepEqual(
            out.map((l) => l.alur_level_sort),
            [1, 3],
        );
    });

    it('finish memotong langkah setelahnya (langkah finish tetap tugas)', () => {
        const out = planTugasFromLevels([level(1), level(2, { alur_aksi: 'finish' }), level(3)]);
        assert.deepEqual(
            out.map((l) => l.alur_level_sort),
            [1, 2],
        );
    });

    it('loop pada langkah persetujuan ditolak', () => {
        assert.throws(() => planTugasFromLevels([level(1, { alur_aksi: 'loop' })]), /Ulangi sampai selesai/);
    });

    it('tanpa langkah efektif ditolak', () => {
        assert.throws(() => planTugasFromLevels([]), /belum punya langkah/);
        assert.throws(() => planTugasFromLevels([level(1, { tembusan: 1 })]), /belum punya langkah/);
    });
});

/** Store in-memory: hierarki unit + pejabat. */
function fakeStore(over: Partial<{
    candidates: AlurCandidate[];
    levels: AlurLevelRow[];
    assignment: { organisasi_id: string; instansi_id: string | null } | null;
    orgs: OrganisasiNode[];
    levelSorts: Record<string, number>;
    kepala: Record<string, string>;
    holders: Record<string, string>;
}> = {}): AlurStore {
    const orgs = over.orgs ?? [];
    return {
        async loadCandidates() {
            return over.candidates ?? [];
        },
        async loadLevels() {
            return over.levels ?? [];
        },
        async requesterAssignment() {
            return over.assignment === undefined ? { organisasi_id: 'unit', instansi_id: INS_A } : over.assignment;
        },
        async getOrganisasi(id) {
            return orgs.find((o) => o.organisasi_id === id) ?? null;
        },
        async levelSort(id) {
            return over.levelSorts?.[id] ?? null;
        },
        async kepalaUserId(orgId) {
            return over.kepala?.[orgId] ?? null;
        },
        async jabatanHolderUserId(id) {
            return over.holders?.[id] ?? null;
        },
    };
}

/** Hierarki: unit (level 3) → bagian (level 2) → direktorat (level 1). */
const ORGS: OrganisasiNode[] = [
    { organisasi_id: 'unit', parent_id: 'bagian', level_sort: 3 },
    { organisasi_id: 'bagian', parent_id: 'dir', level_sort: 2 },
    { organisasi_id: 'dir', parent_id: null, level_sort: 1 },
];

describe('resolveAlurForApproval', () => {
    it('tanpa kandidat → null (fallback matrix lama)', async () => {
        const r = await resolveAlurForApproval(fakeStore(), 'pemohon', { tipeDokumen: 'request' });
        assert.equal(r, null);
    });

    it('kandidat ada tetapi tidak cocok nilai → null', async () => {
        const store = fakeStore({ candidates: [alur('x', { alur_nilai_min: 100 })] });
        assert.equal(await resolveAlurForApproval(store, 'pemohon', { tipeDokumen: 'request', nilai: 10 }), null);
    });

    it('Level menelusuri induk unit pemohon sampai level yang dituju', async () => {
        const store = fakeStore({
            candidates: [alur('x')],
            levels: [
                level(1, { alur_step: 'Level', organisasi_level_id: 'ol-bagian', jabatan_id: null }),
                level(2, { alur_step: 'Level', organisasi_level_id: 'ol-dir', jabatan_id: null }),
            ],
            orgs: ORGS,
            levelSorts: { 'ol-bagian': 2, 'ol-dir': 1 },
            kepala: { bagian: 'u-bagian', dir: 'u-dir' },
        });
        const r = await resolveAlurForApproval(store, 'pemohon', { tipeDokumen: 'request' });
        assert.deepEqual(
            r?.tugas.map((t) => [t.urutan, t.userId]),
            [
                [1, 'u-bagian'],
                [2, 'u-dir'],
            ],
        );
        assert.equal(r?.snapshot.langkah.length, 2);
    });

    it('Organisasi memakai kepala unit; Jabatan memakai pemegang jabatan', async () => {
        const store = fakeStore({
            candidates: [alur('x')],
            levels: [
                level(1, { alur_step: 'Organisasi', organisasi_id: 'bagian', jabatan_id: null }),
                level(2, { alur_step: 'Jabatan', jabatan_id: 'jab-x' }),
            ],
            orgs: ORGS,
            kepala: { bagian: 'u-bagian' },
            holders: { 'jab-x': 'u-jab' },
        });
        const r = await resolveAlurForApproval(store, 'pemohon', { tipeDokumen: 'request' });
        assert.deepEqual(r?.tugas.map((t) => t.userId), ['u-bagian', 'u-jab']);
    });

    it('langkah yang jatuh ke pemohon sendiri dilewati dan urutan dirapatkan', async () => {
        const store = fakeStore({
            candidates: [alur('x')],
            levels: [level(1, { jabatan_id: 'j1' }), level(2, { jabatan_id: 'j2' })],
            holders: { j1: 'pemohon', j2: 'u-2' },
        });
        const r = await resolveAlurForApproval(store, 'pemohon', { tipeDokumen: 'request' });
        assert.deepEqual(r?.tugas.map((t) => [t.urutan, t.userId]), [[1, 'u-2']]);
    });

    it('pemohon tanpa penempatan boleh memakai alur berlangkah Jabatan', async () => {
        const store = fakeStore({
            candidates: [alur('x')],
            assignment: null,
            levels: [level(1, { jabatan_id: 'j1' })],
            holders: { j1: 'u-1' },
        });
        const r = await resolveAlurForApproval(store, 'pic-vendor', { tipeDokumen: 'vendor_onboarding' });
        assert.deepEqual(r?.tugas.map((t) => t.userId), ['u-1']);
    });

    it('semua langkah jatuh ke pemohon → ditolak', async () => {
        const store = fakeStore({
            candidates: [alur('x')],
            levels: [level(1, { jabatan_id: 'j1' })],
            holders: { j1: 'pemohon' },
        });
        await assert.rejects(resolveAlurForApproval(store, 'pemohon', { tipeDokumen: 'request' }), /Anda sendiri/);
    });

    it('pesan pengguna: pemohon tanpa jabatan, unit tanpa kepala, level tidak tercapai, pilihan', async () => {
        const base = { candidates: [alur('x')], orgs: ORGS };
        await assert.rejects(
            resolveAlurForApproval(
                fakeStore({ ...base, assignment: null, levels: [level(1, { alur_step: 'Level', organisasi_level_id: 'ol-1', jabatan_id: null })] }),
                'p',
                { tipeDokumen: 'request' },
            ),
            /belum terhubung ke jabatan/,
        );
        await assert.rejects(
            resolveAlurForApproval(
                fakeStore({
                    ...base,
                    levels: [level(1, { alur_step: 'Organisasi', organisasi_id: 'bagian', jabatan_id: null })],
                }),
                'p',
                { tipeDokumen: 'request' },
            ),
            /belum punya kepala unit/,
        );
        await assert.rejects(
            resolveAlurForApproval(
                fakeStore({
                    ...base,
                    levels: [level(1, { alur_step: 'Level', organisasi_level_id: 'ol-x', jabatan_id: null })],
                    levelSorts: { 'ol-x': 99 },
                }),
                'p',
                { tipeDokumen: 'request' },
            ),
            /Atasan pada level/,
        );
        await assert.rejects(
            resolveAlurForApproval(
                fakeStore({
                    ...base,
                    levels: [level(1, { alur_step: 'Pilihan', pilihan_flag: 'x', jabatan_id: null })],
                }),
                'p',
                { tipeDokumen: 'request' },
            ),
            /Pilihan pengguna/,
        );
    });
});
