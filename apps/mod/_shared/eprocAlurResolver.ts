import type { Knex } from 'knex';
import { STR_TABLE } from './eprocStruktur.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Pesan pengguna untuk kegagalan membentuk tugas approval dari alur master. */
export const ALUR_APPROVAL_MSG = {
    ALUR_TANPA_LANGKAH: 'Alur persetujuan yang dipakai belum punya langkah yang aktif. Hubungi administrator.',
    LOOP_TIDAK_DIDUKUNG:
        'Alur persetujuan memakai aksi "Ulangi sampai selesai" yang belum dapat dipakai pada persetujuan. Hubungi administrator.',
    PILIHAN_TIDAK_DIDUKUNG:
        'Alur persetujuan memuat langkah "Pilihan pengguna" yang belum dapat dipakai pada persetujuan. Hubungi administrator.',
    PEMOHON_TANPA_JABATAN:
        'Akun Anda belum terhubung ke jabatan aktif sehingga alur persetujuan tidak dapat dibentuk. Hubungi administrator.',
    LEVEL_TIDAK_DITEMUKAN:
        'Atasan pada level yang dibutuhkan alur persetujuan tidak ditemukan di struktur unit Anda. Hubungi administrator.',
    UNIT_TANPA_KEPALA: 'Unit penerima pada alur persetujuan belum punya kepala unit aktif. Hubungi administrator.',
    JABATAN_TANPA_PEJABAT: 'Jabatan penerima pada alur persetujuan belum punya pejabat aktif. Hubungi administrator.',
    SEMUA_LANGKAH_TERLEWATI:
        'Semua langkah persetujuan jatuh ke Anda sendiri sehingga tidak ada approver lain. Hubungi administrator.',
} as const;

/** Header alur kandidat untuk sebuah tipe dokumen. */
export type AlurCandidate = {
    alur_id: string;
    alur_nama: string;
    instansi_id: string | null;
    alur_nilai_min: number | null;
    alur_nilai_max: number | null;
    created_at: string | Date | null;
};

/** Langkah alur (baris md_alur_level). */
export type AlurLevelRow = {
    alur_level_id: string;
    alur_level_sort: number;
    alur_level_deskripsi: string;
    alur_step: string;
    organisasi_level_id: string | null;
    organisasi_id: string | null;
    jabatan_id: string | null;
    pilihan_flag: string | null;
    tembusan: number;
    alur_aksi: string;
    alur_level_active: number;
};

/** Penempatan aktif pemohon (unit + instansi). */
export type RequesterAssignment = { organisasi_id: string; instansi_id: string | null };

/** Unit organisasi minimal untuk penelusuran rantai atasan. */
export type OrganisasiNode = {
    organisasi_id: string;
    parent_id: string | null;
    level_sort: number | null;
};

/** Akses data yang dibutuhkan resolver — Knex di produksi, in-memory di tes. */
export interface AlurStore {
    loadCandidates(tipeDokumen: string): Promise<AlurCandidate[]>;
    loadLevels(alurId: string): Promise<AlurLevelRow[]>;
    requesterAssignment(userId: string): Promise<RequesterAssignment | null>;
    getOrganisasi(organisasiId: string): Promise<OrganisasiNode | null>;
    levelSort(organisasiLevelId: string): Promise<number | null>;
    kepalaUserId(organisasiId: string): Promise<string | null>;
    jabatanHolderUserId(jabatanId: string): Promise<string | null>;
}

/** Satu tugas approval hasil rencana alur. */
export type AlurTugasPlan = {
    urutan: number;
    userId: string;
    alurLevelId: string;
    deskripsi: string;
};

/** Hasil resolusi alur untuk satu dokumen. */
export type AlurApprovalPlan = {
    alur: AlurCandidate;
    tugas: AlurTugasPlan[];
    /** Ringkasan alur untuk snapshot instance (riwayat tetap terbaca bila alur diedit). */
    snapshot: {
        alur_id: string;
        alur_nama: string;
        nilai: number | null;
        langkah: { urutan: number; deskripsi: string; user_id: string }[];
    };
};

/** Nilai dokumen masuk rentang alur (min inklusif, max eksklusif; NULL = tanpa batas). */
function inRange(c: AlurCandidate, nilai: number): boolean {
    const okMin = c.alur_nilai_min === null || nilai >= c.alur_nilai_min;
    const okMax = c.alur_nilai_max === null || nilai < c.alur_nilai_max;
    return okMin && okMax;
}

/** Alur punya batas nilai (min atau max). */
function hasRange(c: AlurCandidate): boolean {
    return c.alur_nilai_min !== null || c.alur_nilai_max !== null;
}

/** Waktu buat sebagai angka untuk tie-break (kosong = paling akhir). */
function createdMs(c: AlurCandidate): number {
    if (c.created_at === null) return Number.MAX_SAFE_INTEGER;
    const t = c.created_at instanceof Date ? c.created_at.getTime() : Date.parse(String(c.created_at));
    return Number.isFinite(t) ? t : Number.MAX_SAFE_INTEGER;
}

/**
 * Pilih alur: instansi pemohon atau semua instansi; cocok rentang nilai; spesifik menang
 * (instansi, lalu punya rentang), lalu paling lama dibuat, lalu alur_id.
 */
export function pickAlur(
    candidates: AlurCandidate[],
    opts: { instansiId: string | null; nilai: number | null },
): AlurCandidate | null {
    const eligible = candidates.filter((c) => {
        const instansiOk = c.instansi_id === null || (opts.instansiId !== null && c.instansi_id === opts.instansiId);
        if (!instansiOk) return false;
        // Tanpa nilai dokumen, hanya alur tanpa rentang yang boleh dipakai.
        if (opts.nilai === null) return !hasRange(c);
        return inRange(c, opts.nilai);
    });
    if (eligible.length === 0) return null;
    const sorted = [...eligible].sort((a, b) => {
        const ia = a.instansi_id !== null ? 0 : 1;
        const ib = b.instansi_id !== null ? 0 : 1;
        if (ia !== ib) return ia - ib;
        const ra = hasRange(a) ? 0 : 1;
        const rb = hasRange(b) ? 0 : 1;
        if (ra !== rb) return ra - rb;
        const ca = createdMs(a);
        const cb = createdMs(b);
        if (ca !== cb) return ca - cb;
        return a.alur_id < b.alur_id ? -1 : 1;
    });
    return sorted[0]!;
}

/**
 * Langkah efektif untuk persetujuan: aktif, urut; tembusan tidak jadi tugas;
 * aksi finish memotong langkah berikutnya; aksi loop belum didukung.
 */
export function planTugasFromLevels(levels: AlurLevelRow[]): AlurLevelRow[] {
    const active = levels
        .filter((l) => Number(l.alur_level_active) === 1)
        .sort((a, b) => a.alur_level_sort - b.alur_level_sort);
    const out: AlurLevelRow[] = [];
    for (const l of active) {
        const tembusan = Number(l.tembusan) === 1;
        if (!tembusan) {
            if (l.alur_aksi === 'loop') {
                throw errValidate(ALUR_APPROVAL_MSG.LOOP_TIDAK_DIDUKUNG);
            }
            out.push(l);
        }
        if (l.alur_aksi === 'finish') break;
    }
    if (out.length === 0) {
        throw errValidate(ALUR_APPROVAL_MSG.ALUR_TANPA_LANGKAH);
    }
    return out;
}

/** Batas telusur rantai induk unit (cegah loop data korup). */
const MAX_ORG_DEPTH = 32;

/** Cari user approver untuk satu langkah alur. */
export async function resolveAlurLevelUser(
    store: AlurStore,
    assignment: RequesterAssignment | null,
    level: AlurLevelRow,
): Promise<string> {
    if (level.alur_step === 'Jabatan') {
        const id = level.jabatan_id ? await store.jabatanHolderUserId(level.jabatan_id) : null;
        if (!id) throw errValidate(ALUR_APPROVAL_MSG.JABATAN_TANPA_PEJABAT);
        return id;
    }
    if (level.alur_step === 'Organisasi') {
        const id = level.organisasi_id ? await store.kepalaUserId(level.organisasi_id) : null;
        if (!id) throw errValidate(ALUR_APPROVAL_MSG.UNIT_TANPA_KEPALA);
        return id;
    }
    if (level.alur_step === 'Level' || level.alur_step === 'All Level') {
        // Langkah Level menelusuri atasan dari unit pemohon, jadi butuh penempatan pemohon.
        if (!assignment) throw errValidate(ALUR_APPROVAL_MSG.PEMOHON_TANPA_JABATAN);
        const sort = level.organisasi_level_id ? await store.levelSort(level.organisasi_level_id) : null;
        if (sort === null) throw errValidate(ALUR_APPROVAL_MSG.LEVEL_TIDAK_DITEMUKAN);
        // Telusuri dari unit pemohon ke atas sampai unit yang level_sort-nya sama dengan level langkah.
        let cur: string | null = assignment.organisasi_id;
        for (let depth = 0; cur && depth < MAX_ORG_DEPTH; depth += 1) {
            const org = await store.getOrganisasi(cur);
            if (!org) break;
            if (org.level_sort === sort) {
                const id = await store.kepalaUserId(org.organisasi_id);
                if (!id) throw errValidate(ALUR_APPROVAL_MSG.UNIT_TANPA_KEPALA);
                return id;
            }
            cur = org.parent_id;
        }
        throw errValidate(ALUR_APPROVAL_MSG.LEVEL_TIDAK_DITEMUKAN);
    }
    throw errValidate(ALUR_APPROVAL_MSG.PILIHAN_TIDAK_DIDUKUNG);
}

/**
 * Bentuk rencana tugas approval dari alur master. Null bila tidak ada alur yang cocok
 * (pemanggil memakai approval_matrix lama sebagai fallback).
 */
export async function resolveAlurForApproval(
    store: AlurStore,
    requesterUserId: string,
    params: { tipeDokumen: string; nilai?: number | null },
): Promise<AlurApprovalPlan | null> {
    const nilai = params.nilai === undefined || params.nilai === null || !Number.isFinite(params.nilai) ? null : params.nilai;
    const candidates = await store.loadCandidates(params.tipeDokumen);
    if (candidates.length === 0) {
        console.warn(`[eproc-alur] tidak ada alur aktif berflag "${params.tipeDokumen}" → fallback approval_matrix`);
        return null;
    }

    const assignment = await store.requesterAssignment(requesterUserId);
    const alur = pickAlur(candidates, { instansiId: assignment?.instansi_id ?? null, nilai });
    if (!alur) {
        console.warn(
            `[eproc-alur] ${candidates.length} alur berflag "${params.tipeDokumen}" tidak cocok ` +
                `(instansi pemohon=${assignment?.instansi_id ?? 'tidak ada penempatan'}, nilai=${nilai ?? 'kosong'}) → fallback approval_matrix`,
        );
        return null;
    }

    // Pemohon tanpa penempatan (mis. PIC penyedia) hanya boleh memakai langkah Jabatan/Organisasi.
    const steps = planTugasFromLevels(await store.loadLevels(alur.alur_id));

    const tugas: AlurTugasPlan[] = [];
    for (const step of steps) {
        const userId = await resolveAlurLevelUser(store, assignment, step);
        // Approver = pemohon sendiri: langkah dilewati agar tidak menyetujui dokumen sendiri.
        if (userId === requesterUserId) continue;
        tugas.push({
            urutan: tugas.length + 1,
            userId,
            alurLevelId: step.alur_level_id,
            deskripsi: step.alur_level_deskripsi,
        });
    }
    if (tugas.length === 0) {
        throw errValidate(ALUR_APPROVAL_MSG.SEMUA_LANGKAH_TERLEWATI);
    }
    return {
        alur,
        tugas,
        snapshot: {
            alur_id: alur.alur_id,
            alur_nama: alur.alur_nama,
            nilai,
            langkah: tugas.map((t) => ({ urutan: t.urutan, deskripsi: t.deskripsi, user_id: t.userId })),
        },
    };
}

/** Angka dari NUMERIC pg (string) atau null. */
function numOrNull(v: unknown): number | null {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

/** Cache ada-tidaknya kolom rentang nilai (skrip 119 mungkin belum dijalankan). */
let nilaiColumnsCache: boolean | null = null;

/** Store Knex nyata; tabel md_alur belum ada → tanpa kandidat (fallback matrix lama). */
export function knexAlurStore(knex: Knex, tenantId: string): AlurStore {
    return {
        async loadCandidates(tipeDokumen) {
            if (!(await knex.schema.hasTable('md_alur'))) return [];
            if (nilaiColumnsCache === null) {
                nilaiColumnsCache = await knex.schema.hasColumn('md_alur', 'alur_nilai_min');
            }
            const cols = ['alur_id', 'alur_nama', 'instansi_id', 'created_at'];
            if (nilaiColumnsCache) cols.push('alur_nilai_min', 'alur_nilai_max');
            const rows = (await knex('md_alur')
                .where({ tenant_id: tenantId, alur_active: 1 })
                .whereRaw('alur_flag @> ?::jsonb', [JSON.stringify([tipeDokumen])])
                .select(cols)) as Record<string, unknown>[];
            return rows.map((r) => ({
                alur_id: String(r.alur_id),
                alur_nama: String(r.alur_nama),
                instansi_id: r.instansi_id ? String(r.instansi_id) : null,
                alur_nilai_min: numOrNull(r.alur_nilai_min),
                alur_nilai_max: numOrNull(r.alur_nilai_max),
                created_at: (r.created_at as string | Date | null) ?? null,
            }));
        },
        async loadLevels(alurId) {
            const rows = (await knex('md_alur_level')
                .where({ tenant_id: tenantId, alur_id: alurId, alur_level_active: 1 })
                .orderBy('alur_level_sort', 'asc')) as Record<string, unknown>[];
            return rows.map((r) => ({
                alur_level_id: String(r.alur_level_id),
                alur_level_sort: Number(r.alur_level_sort),
                alur_level_deskripsi: String(r.alur_level_deskripsi),
                alur_step: String(r.alur_step),
                organisasi_level_id: r.organisasi_level_id ? String(r.organisasi_level_id) : null,
                organisasi_id: r.organisasi_id ? String(r.organisasi_id) : null,
                jabatan_id: r.jabatan_id ? String(r.jabatan_id) : null,
                pilihan_flag: r.pilihan_flag ? String(r.pilihan_flag) : null,
                tembusan: Number(r.tembusan),
                alur_aksi: String(r.alur_aksi),
                alur_level_active: Number(r.alur_level_active),
            }));
        },
        async requesterAssignment(userId) {
            const row = (await knex(`${STR_TABLE.userJabatan} as uj`)
                .innerJoin(`${STR_TABLE.organisasi} as o`, 'o.organisasi_id', 'uj.organisasi_id')
                .where({ 'uj.user_id': userId, 'uj.tenant_id': tenantId, 'uj.active': 1 })
                .orderBy('uj.is_primary', 'desc')
                .orderBy('uj.user_jabatan_id', 'asc')
                .select('uj.organisasi_id', knex.raw('COALESCE(uj.instansi_id, o.instansi_id) AS instansi_id'))
                .first()) as Record<string, unknown> | undefined;
            if (!row) return null;
            return {
                organisasi_id: String(row.organisasi_id),
                instansi_id: row.instansi_id ? String(row.instansi_id) : null,
            };
        },
        async getOrganisasi(organisasiId) {
            const row = (await knex(STR_TABLE.organisasi)
                .where({ organisasi_id: organisasiId, tenant_id: tenantId })
                .first('organisasi_id', 'parent_id', 'level_sort')) as Record<string, unknown> | undefined;
            if (!row) return null;
            return {
                organisasi_id: String(row.organisasi_id),
                parent_id: row.parent_id ? String(row.parent_id) : null,
                level_sort: row.level_sort === null || row.level_sort === undefined ? null : Number(row.level_sort),
            };
        },
        async levelSort(organisasiLevelId) {
            const row = (await knex(STR_TABLE.organisasiLevel)
                .where({ organisasi_level_id: organisasiLevelId, tenant_id: tenantId })
                .first('organisasi_level_sort')) as Record<string, unknown> | undefined;
            return row ? Number(row.organisasi_level_sort) : null;
        },
        async kepalaUserId(organisasiId) {
            const row = (await knex(`${STR_TABLE.userJabatan} as uj`)
                .innerJoin(`${STR_TABLE.jabatan} as j`, 'j.jabatan_id', 'uj.jabatan_id')
                .where({
                    'uj.organisasi_id': organisasiId,
                    'uj.tenant_id': tenantId,
                    'uj.active': 1,
                    'j.active': 1,
                    'j.status_kepala': 1,
                })
                .orderBy('uj.is_primary', 'desc')
                .orderBy('uj.user_id', 'asc')
                .first('uj.user_id')) as Record<string, unknown> | undefined;
            return row ? String(row.user_id) : null;
        },
        async jabatanHolderUserId(jabatanId) {
            const row = (await knex(STR_TABLE.userJabatan)
                .where({ jabatan_id: jabatanId, tenant_id: tenantId, active: 1 })
                .orderBy('is_primary', 'desc')
                .orderBy('user_id', 'asc')
                .first('user_id')) as Record<string, unknown> | undefined;
            return row ? String(row.user_id) : null;
        },
    };
}
